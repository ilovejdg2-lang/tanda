#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, Address, Env, Map, Vec,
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

/// Neutral vault for a rotating savings group.
/// Funds move only through contribute, payout, and refund_round.
#[contract]
pub struct TandaContract;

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
        Ok(())
    }
}

#[cfg(test)]
mod test;
