#![no_std]

use soroban_sdk::{contracterror, contracttype, Address, Map, Vec};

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

use soroban_sdk::{contract, contractimpl, Env};

/// Neutral vault for a rotating savings group.
#[contract]
pub struct TandaContract;

#[contractimpl]
impl TandaContract {
    /// Placeholder kept only until initialization lands in the next commit.
    pub fn version(_env: Env) -> u32 {
        1
    }
}

#[cfg(test)]
mod test;
