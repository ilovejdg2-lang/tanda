use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, IntoVal,
};

struct Fixture {
    env: Env,
    contract_id: Address,
    token_id: Address,
    members: [Address; 3],
    contribution: i128,
    round_secs: u64,
}

fn setup() -> Fixture {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|ledger| {
        ledger.timestamp = 1_700_000_000;
        ledger.sequence_number = 100;
    });

    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin);
    let token_id = sac.address();
    let asset = StellarAssetClient::new(&env, &token_id);

    let members = [
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
    ];
    let contribution: i128 = 100;
    let round_secs: u64 = 1_000;

    for member in members.iter() {
        asset.mint(member, &10_000);
    }

    let contract_id = env.register(TandaContract, ());
    let client = TandaContractClient::new(&env, &contract_id);
    client.init(
        &token_id,
        &vec![
            &env,
            members[0].clone(),
            members[1].clone(),
            members[2].clone(),
        ],
        &contribution,
        &round_secs,
    );

    Fixture {
        env,
        contract_id,
        token_id,
        members,
        contribution,
        round_secs,
    }
}

fn client(f: &Fixture) -> TandaContractClient<'_> {
    TandaContractClient::new(&f.env, &f.contract_id)
}

fn token(f: &Fixture) -> TokenClient<'_> {
    TokenClient::new(&f.env, &f.token_id)
}

fn approve_all(f: &Fixture, amount: i128) {
    let expiration = f.env.ledger().sequence() + 10_000;
    for member in f.members.iter() {
        token(f).approve(member, &f.contract_id, &amount, &expiration);
    }
}

fn pot(f: &Fixture) -> i128 {
    token(f).balance(&f.contract_id)
}

fn pay_all(f: &Fixture) {
    let c = client(f);
    for member in f.members.iter() {
        c.contribute(member);
    }
}

#[test]
fn all_contribute_then_payout_pays_current_beneficiary_and_advances() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    let t = token(&f);

    let first = f.members[0].clone();
    let before = t.balance(&first);

    pay_all(&f);
    assert_eq!(pot(&f), f.contribution * 3);
    assert_eq!(c.get_round().index, 0);

    c.payout();

    let pot_amount = f.contribution * 3;
    assert_eq!(t.balance(&first), before - f.contribution + pot_amount);
    assert_eq!(pot(&f), 0);
    let round = c.get_round();
    assert_eq!(round.index, 1);
    assert_eq!(c.get_status(), Status::Active);
    assert!(!c.has_paid(&f.members[0]));
    assert!(!c.has_paid(&f.members[1]));
    assert!(!c.has_paid(&f.members[2]));
}

#[test]
fn full_cycle_of_n_rounds_ends_completed() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    let t = token(&f);

    let starts: [i128; 3] = [
        t.balance(&f.members[0]),
        t.balance(&f.members[1]),
        t.balance(&f.members[2]),
    ];

    for expected_index in 0..3u32 {
        assert_eq!(c.get_round().index, expected_index);
        pay_all(&f);
        c.payout();
        if expected_index < 2 {
            assert_eq!(c.get_status(), Status::Active);
            assert_eq!(c.get_round().index, expected_index + 1);
        }
    }

    assert_eq!(c.get_status(), Status::Completed);
    assert_eq!(pot(&f), 0);

    // Each member paid 3 times and received the pot once.
    let pot_amount = f.contribution * 3;
    for (i, member) in f.members.iter().enumerate() {
        assert_eq!(
            t.balance(member),
            starts[i] - f.contribution * 3 + pot_amount
        );
    }

    let err = c.try_contribute(&f.members[0]);
    assert_eq!(err, Err(Ok(Error::NotActive)));
}

#[test]
fn expired_incomplete_round_refunds_exact_contributions() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    let t = token(&f);

    let before0 = t.balance(&f.members[0]);
    let before1 = t.balance(&f.members[1]);
    let before2 = t.balance(&f.members[2]);

    c.contribute(&f.members[0]);
    c.contribute(&f.members[1]);
    assert_eq!(pot(&f), f.contribution * 2);

    f.env.ledger().with_mut(|ledger| {
        ledger.timestamp += f.round_secs + 1;
    });

    c.refund_round();

    assert_eq!(t.balance(&f.members[0]), before0);
    assert_eq!(t.balance(&f.members[1]), before1);
    assert_eq!(t.balance(&f.members[2]), before2);
    assert_eq!(pot(&f), 0);

    let round = c.get_round();
    assert_eq!(round.index, 0);
    assert_eq!(
        round.deadline,
        1_700_000_000 + f.round_secs + 1 + f.round_secs
    );
    assert!(!c.has_paid(&f.members[0]));
    assert!(!c.has_paid(&f.members[1]));
    assert_eq!(c.get_status(), Status::Active);
}

#[test]
fn stranger_cannot_contribute() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    let before = pot(&f);

    let stranger = Address::generate(&f.env);
    StellarAssetClient::new(&f.env, &f.token_id).mint(&stranger, &10_000);
    token(&f).approve(
        &stranger,
        &f.contract_id,
        &(f.contribution * 3),
        &(f.env.ledger().sequence() + 10_000),
    );

    let err = c.try_contribute(&stranger);
    assert_eq!(err, Err(Ok(Error::NotMember)));
    assert_eq!(pot(&f), before);
}

#[test]
fn contribute_on_behalf_of_another_member_without_signature_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    let before = pot(&f);

    // Another member signs, but the contribution is requested for members[0].
    let result = c
        .mock_auths(&[MockAuth {
            address: &f.members[1],
            invoke: &MockAuthInvoke {
                contract: &f.contract_id,
                fn_name: "contribute",
                args: (f.members[0].clone(),).into_val(&f.env),
                sub_invokes: &[],
            },
        }])
        .try_contribute(&f.members[0]);

    assert!(result.is_err());
    assert_eq!(pot(&f), before);
    assert!(!c.has_paid(&f.members[0]));

    // A call with no authorization at all must also fail.
    let unsigned = c.mock_auths(&[]).try_contribute(&f.members[0]);
    assert!(unsigned.is_err());
    assert_eq!(pot(&f), before);
}

#[test]
fn payout_before_everyone_paid_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    c.contribute(&f.members[1]);
    let before = pot(&f);

    let err = c.try_payout();
    assert_eq!(err, Err(Ok(Error::NotAllPaid)));
    assert_eq!(pot(&f), before);
    assert_eq!(c.get_round().index, 0);
}

#[test]
fn refund_before_deadline_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    let before = pot(&f);
    let balance_before = token(&f).balance(&f.members[0]);

    let err = c.try_refund_round();
    assert_eq!(err, Err(Ok(Error::NotExpired)));
    assert_eq!(pot(&f), before);
    assert_eq!(token(&f).balance(&f.members[0]), balance_before);
}

#[test]
fn double_contribute_in_the_same_round_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    let before = pot(&f);
    let balance_before = token(&f).balance(&f.members[0]);

    let err = c.try_contribute(&f.members[0]);
    assert_eq!(err, Err(Ok(Error::AlreadyPaid)));
    assert_eq!(pot(&f), before);
    assert_eq!(token(&f).balance(&f.members[0]), balance_before);
}

#[test]
fn contribute_without_prior_approve_fails() {
    let f = setup();
    let c = client(&f);
    let before = pot(&f);
    let balance_before = token(&f).balance(&f.members[0]);

    // No allowance was granted, so transfer_from must reject the pull.
    let err = c.try_contribute(&f.members[0]);
    assert!(err.is_err());
    assert_eq!(pot(&f), before);
    assert_eq!(token(&f).balance(&f.members[0]), balance_before);
    assert!(!c.has_paid(&f.members[0]));

    // An allowance smaller than the contribution is also insufficient.
    token(&f).approve(
        &f.members[0],
        &f.contract_id,
        &(f.contribution - 1),
        &(f.env.ledger().sequence() + 10_000),
    );
    let short = c.try_contribute(&f.members[0]);
    assert!(short.is_err());
    assert_eq!(pot(&f), before);
    assert_eq!(token(&f).balance(&f.members[0]), balance_before);
}

#[test]
fn second_init_fails_and_keeps_original_rules() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    let before = pot(&f);
    let config_before = c.get_config();

    let err = c.try_init(
        &f.token_id,
        &vec![
            &f.env,
            f.members[0].clone(),
            f.members[1].clone(),
            f.members[2].clone(),
        ],
        &(f.contribution * 9),
        &f.round_secs,
    );
    assert_eq!(err, Err(Ok(Error::AlreadyInitialized)));
    assert_eq!(pot(&f), before);
    assert_eq!(c.get_config(), config_before);
    assert_eq!(c.get_config().contribution, f.contribution);
}

#[test]
fn failed_attempts_leave_the_contract_balance_unchanged() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    let locked = pot(&f);
    assert_eq!(locked, f.contribution);

    let stranger = Address::generate(&f.env);
    assert_eq!(c.try_contribute(&stranger), Err(Ok(Error::NotMember)));
    assert_eq!(pot(&f), locked);

    assert_eq!(c.try_contribute(&f.members[0]), Err(Ok(Error::AlreadyPaid)));
    assert_eq!(pot(&f), locked);

    assert_eq!(c.try_payout(), Err(Ok(Error::NotAllPaid)));
    assert_eq!(pot(&f), locked);

    assert_eq!(c.try_refund_round(), Err(Ok(Error::NotExpired)));
    assert_eq!(pot(&f), locked);

    let reinit = c.try_init(
        &f.token_id,
        &vec![&f.env, f.members[1].clone(), f.members[2].clone()],
        &50,
        &10,
    );
    assert_eq!(reinit, Err(Ok(Error::AlreadyInitialized)));
    assert_eq!(pot(&f), locked);
    assert_eq!(c.pot_balance(), locked);
}

#[test]
fn second_payout_of_the_same_round_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 6);
    let c = client(&f);
    pay_all(&f);
    c.payout();
    assert_eq!(c.get_round().index, 1);
    let before = pot(&f);

    let err = c.try_payout();
    assert_eq!(err, Err(Ok(Error::NotAllPaid)));
    assert_eq!(pot(&f), before);
    assert_eq!(c.get_round().index, 1);
}

#[test]
fn refund_after_everyone_paid_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    pay_all(&f);
    let before = pot(&f);
    assert_eq!(before, f.contribution * 3);

    f.env.ledger().with_mut(|ledger| {
        ledger.timestamp += f.round_secs + 1;
    });

    let err = c.try_refund_round();
    assert_eq!(err, Err(Ok(Error::RoundStillFunded)));
    assert_eq!(pot(&f), before);
}

#[test]
fn contribute_after_deadline_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    c.contribute(&f.members[0]);
    let before = pot(&f);

    f.env.ledger().with_mut(|ledger| {
        ledger.timestamp += f.round_secs + 1;
    });

    let err = c.try_contribute(&f.members[1]);
    assert_eq!(err, Err(Ok(Error::RoundExpired)));
    assert_eq!(pot(&f), before);
    assert!(!c.has_paid(&f.members[1]));
}

#[test]
fn init_rejects_non_positive_contribution() {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin);
    let members = [Address::generate(&env), Address::generate(&env)];
    let contract_id = env.register(TandaContract, ());
    let c = TandaContractClient::new(&env, &contract_id);

    let err = c.try_init(
        &sac.address(),
        &vec![&env, members[0].clone(), members[1].clone()],
        &0,
        &100,
    );
    assert_eq!(err, Err(Ok(Error::InvalidContribution)));
    assert_eq!(c.try_get_config(), Err(Ok(Error::NotInitialized)));
}

#[test]
fn payout_after_completion_fails() {
    let f = setup();
    approve_all(&f, f.contribution * 3);
    let c = client(&f);
    for _ in 0..3 {
        pay_all(&f);
        c.payout();
    }
    assert_eq!(c.get_status(), Status::Completed);
    let before = pot(&f);

    let err = c.try_payout();
    assert_eq!(err, Err(Ok(Error::NotActive)));
    assert_eq!(pot(&f), before);
}
