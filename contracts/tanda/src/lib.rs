#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env, Map,
    Vec,
};

/// Persistent storage keys. All contract state lives in persistent storage
/// so balances and round progress survive ledger archival windows.
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    Round,
    Status,
}

/// Immutable rules of a tanda, written once at initialization.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub token: Address,
    pub contribution: i128,
    pub round_secs: u64,
    pub members: Vec<Address>,
}

/// In-flight round: payout order index, deadline, and who has already paid.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Round {
    pub index: u32,
    pub deadline: u64,
    pub paid: Map<Address, bool>,
}

/// Lifecycle of the tanda. Completed tandas reject further contributions.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    Active,
    Completed,
}

/// Explicit failures. Callers and tests can match the exact code.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidMembers = 3,
    DuplicateMember = 4,
    InvalidContribution = 5,
    InvalidRoundDuration = 6,
    NotMember = 7,
    AlreadyPaid = 8,
    RoundExpired = 9,
    NotAllPaid = 10,
    NotExpired = 11,
    NotActive = 12,
    RoundStillFunded = 13,
    Overflow = 14,
}

/// Emitted after a member contribution is pulled into the vault.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Contributed {
    #[topic]
    pub member: Address,
    pub round: u32,
    pub amount: i128,
}

/// Emitted after the pot is paid to the beneficiary of the round.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PaidOut {
    #[topic]
    pub beneficiary: Address,
    pub round: u32,
    pub amount: i128,
}

/// Emitted after an incomplete expired round returns contributions.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Refunded {
    #[topic]
    pub round: u32,
    pub amount: i128,
    pub members_refunded: u32,
}

/// Neutral vault for a rotating savings group.
/// Funds move only through contribute, payout, and refund_round.
#[contract]
pub struct TandaContract;

/// ~30 days of ledgers, refreshed whenever remaining TTL drops under ~1 day.
const TTL_THRESHOLD: u32 = 17_280;
const TTL_EXTEND_TO: u32 = 518_400;

fn bump_ttl(env: &Env) {
    let storage = env.storage().persistent();
    if storage.has(&DataKey::Config) {
        storage.extend_ttl(&DataKey::Config, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    if storage.has(&DataKey::Round) {
        storage.extend_ttl(&DataKey::Round, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
    if storage.has(&DataKey::Status) {
        storage.extend_ttl(&DataKey::Status, TTL_THRESHOLD, TTL_EXTEND_TO);
    }
}

fn load_config(env: &Env) -> Result<Config, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Config)
        .ok_or(Error::NotInitialized)
}

fn load_round(env: &Env) -> Result<Round, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Round)
        .ok_or(Error::NotInitialized)
}

fn load_status(env: &Env) -> Result<Status, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Status)
        .ok_or(Error::NotInitialized)
}

fn is_member(members: &Vec<Address>, member: &Address) -> bool {
    for candidate in members.iter() {
        if candidate == *member {
            return true;
        }
    }
    false
}

fn has_paid_round(round: &Round, member: &Address) -> bool {
    round.paid.get(member.clone()).unwrap_or(false)
}

fn all_paid(members: &Vec<Address>, round: &Round) -> bool {
    for member in members.iter() {
        if !has_paid_round(round, &member) {
            return false;
        }
    }
    true
}

fn empty_paid(env: &Env, members: &Vec<Address>) -> Map<Address, bool> {
    let mut paid = Map::new(env);
    for member in members.iter() {
        paid.set(member, false);
    }
    paid
}

fn has_duplicates(members: &Vec<Address>) -> bool {
    let len = members.len();
    let mut i = 0;
    while i < len {
        let Some(left) = members.get(i) else {
            return true;
        };
        let mut j = i + 1;
        while j < len {
            let Some(right) = members.get(j) else {
                return true;
            };
            if left == right {
                return true;
            }
            j += 1;
        }
        i += 1;
    }
    false
}

#[contractimpl]
impl TandaContract {
    /// Create the tanda once. Members must be unique, at least two,
    /// and the contribution must be strictly positive.
    pub fn init(
        env: Env,
        token: Address,
        members: Vec<Address>,
        contribution: i128,
        round_secs: u64,
    ) -> Result<(), Error> {
        if env.storage().persistent().has(&DataKey::Config) {
            return Err(Error::AlreadyInitialized);
        }
        if members.len() < 2 {
            return Err(Error::InvalidMembers);
        }
        if has_duplicates(&members) {
            return Err(Error::DuplicateMember);
        }
        if contribution <= 0 {
            return Err(Error::InvalidContribution);
        }
        if round_secs == 0 {
            return Err(Error::InvalidRoundDuration);
        }

        let deadline = env
            .ledger()
            .timestamp()
            .checked_add(round_secs)
            .ok_or(Error::Overflow)?;

        let config = Config {
            token,
            contribution,
            round_secs,
            members: members.clone(),
        };
        let round = Round {
            index: 0,
            deadline,
            paid: empty_paid(&env, &members),
        };

        env.storage().persistent().set(&DataKey::Config, &config);
        env.storage().persistent().set(&DataKey::Round, &round);
        env.storage()
            .persistent()
            .set(&DataKey::Status, &Status::Active);
        bump_ttl(&env);
        Ok(())
    }

    /// Pull the exact contribution from a member who previously approved
    /// this contract as spender. The member must authorize the call.
    pub fn contribute(env: Env, member: Address) -> Result<(), Error> {
        member.require_auth();
        bump_ttl(&env);

        if load_status(&env)? != Status::Active {
            return Err(Error::NotActive);
        }

        let config = load_config(&env)?;
        if !is_member(&config.members, &member) {
            return Err(Error::NotMember);
        }

        let mut round = load_round(&env)?;
        if env.ledger().timestamp() > round.deadline {
            return Err(Error::RoundExpired);
        }
        if has_paid_round(&round, &member) {
            return Err(Error::AlreadyPaid);
        }

        // Spender is this contract. The member authorizes only the approved amount.
        let vault = env.current_contract_address();
        let client = token::Client::new(&env, &config.token);
        client.transfer_from(&vault, &member, &vault, &config.contribution);

        round.paid.set(member.clone(), true);
        env.storage().persistent().set(&DataKey::Round, &round);

        Contributed {
            member,
            round: round.index,
            amount: config.contribution,
        }
        .publish(&env);
        Ok(())
    }

    /// Anyone may trigger settlement, but the pot moves only when every
    /// member has contributed. Pays members[round.index] and advances.
    pub fn payout(env: Env) -> Result<(), Error> {
        bump_ttl(&env);
        if load_status(&env)? != Status::Active {
            return Err(Error::NotActive);
        }

        let config = load_config(&env)?;
        let round = load_round(&env)?;
        if !all_paid(&config.members, &round) {
            return Err(Error::NotAllPaid);
        }

        let beneficiary = config
            .members
            .get(round.index)
            .ok_or(Error::NotActive)?;
        let count = config.members.len() as i128;
        let amount = config
            .contribution
            .checked_mul(count)
            .ok_or(Error::Overflow)?;

        let vault = env.current_contract_address();
        let client = token::Client::new(&env, &config.token);
        client.transfer(&vault, &beneficiary, &amount);

        PaidOut {
            beneficiary,
            round: round.index,
            amount,
        }
        .publish(&env);

        let next_index = round.index.checked_add(1).ok_or(Error::Overflow)?;
        if next_index >= config.members.len() {
            env.storage()
                .persistent()
                .set(&DataKey::Status, &Status::Completed);
        } else {
            let deadline = env
                .ledger()
                .timestamp()
                .checked_add(config.round_secs)
                .ok_or(Error::Overflow)?;
            let next = Round {
                index: next_index,
                deadline,
                paid: empty_paid(&env, &config.members),
            };
            env.storage().persistent().set(&DataKey::Round, &next);
        }
        Ok(())
    }

    /// If the deadline passed and the round is incomplete, return the
    /// contribution to every member who paid, then reopen the same round.
    pub fn refund_round(env: Env) -> Result<(), Error> {
        bump_ttl(&env);
        if load_status(&env)? != Status::Active {
            return Err(Error::NotActive);
        }

        let config = load_config(&env)?;
        let round = load_round(&env)?;
        if env.ledger().timestamp() <= round.deadline {
            return Err(Error::NotExpired);
        }
        if all_paid(&config.members, &round) {
            return Err(Error::RoundStillFunded);
        }

        let vault = env.current_contract_address();
        let client = token::Client::new(&env, &config.token);
        let mut refunded_total: i128 = 0;
        let mut members_refunded: u32 = 0;

        for member in config.members.iter() {
            if has_paid_round(&round, &member) {
                client.transfer(&vault, &member, &config.contribution);
                refunded_total = refunded_total
                    .checked_add(config.contribution)
                    .ok_or(Error::Overflow)?;
                members_refunded = members_refunded.checked_add(1).ok_or(Error::Overflow)?;
            }
        }

        let deadline = env
            .ledger()
            .timestamp()
            .checked_add(config.round_secs)
            .ok_or(Error::Overflow)?;
        let reset = Round {
            index: round.index,
            deadline,
            paid: empty_paid(&env, &config.members),
        };
        env.storage().persistent().set(&DataKey::Round, &reset);

        Refunded {
            round: round.index,
            amount: refunded_total,
            members_refunded,
        }
        .publish(&env);
        Ok(())
    }

    pub fn get_config(env: Env) -> Result<Config, Error> {
        bump_ttl(&env);
        load_config(&env)
    }

    pub fn get_round(env: Env) -> Result<Round, Error> {
        bump_ttl(&env);
        load_round(&env)
    }

    pub fn get_status(env: Env) -> Result<Status, Error> {
        bump_ttl(&env);
        load_status(&env)
    }

    pub fn has_paid(env: Env, member: Address) -> Result<bool, Error> {
        bump_ttl(&env);
        let round = load_round(&env)?;
        Ok(has_paid_round(&round, &member))
    }

    /// Live token balance held by this contract.
    pub fn pot_balance(env: Env) -> Result<i128, Error> {
        bump_ttl(&env);
        let config = load_config(&env)?;
        let client = token::Client::new(&env, &config.token);
        Ok(client.balance(&env.current_contract_address()))
    }
}

#[cfg(test)]
mod test;
