#![no_std]

use soroban_sdk::{contract, contractimpl, Env};

/// Neutral vault for a rotating savings group.
#[contract]
pub struct TandaContract;

#[contractimpl]
impl TandaContract {
    /// Placeholder kept only until storage types land in the next commit.
    pub fn version(_env: Env) -> u32 {
        1
    }
}

#[cfg(test)]
mod test;
