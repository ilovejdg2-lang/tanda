# Tanda

**Tu tanda, sin que nadie pueda irse con el dinero.**

Caja neutral en Soroban para tandas, juntas y cadenas de ahorro.

![Soroban](https://img.shields.io/badge/Soroban-Rust-20D68B)
![Testnet](https://img.shields.io/badge/Stellar-Testnet-5B8CFF)
![Tests](https://img.shields.io/badge/cargo%20test-16%20passing-F5B83D)

## Capturas

![Landing](docs/screenshots/landing-desktop.png)

![Mi tanda](docs/screenshots/app-desktop.png)

![Transparencia](docs/screenshots/transparency-desktop.png)

![Landing en móvil](docs/screenshots/landing-mobile.png)

![Mi tanda en móvil](docs/screenshots/app-mobile.png)

![Transparencia en móvil](docs/screenshots/transparency-mobile.png)

## Problema

En Latinoamérica millones de personas ahorran en tandas, juntas o cadenas: un grupo aporta una cuota fija cada periodo y en cada ronda uno distinto se lleva el total. El esquema funciona por confianza. El organizador puede desaparecer con el dinero, alguien puede dejar de pagar después de cobrar, y nadie puede auditar los movimientos.

## Para quién es

Para grupos de amigos, familias, vecinos y microemprendedores que ya hacen tandas con efectivo, SINPE o Zelle y quieren eliminar el riesgo del organizador.

## Cómo se mueve el dinero y por qué

El miembro no entrega una custodia abierta. Autoriza un monto exacto con `approve`, y el contrato, como *spender*, cobra esa cuota con `transfer_from`. El contrato guarda el pozo. Solo lo paga al beneficiario de la ronda si todos aportaron. Si la ronda vence incompleta, devuelve la cuota a quienes sí pagaron.

Ese orden importa: la autorización es limitada, los fondos quedan bajo reglas del contrato, y la salida ocurre solo cuando se cumple la condición de pago o de reembolso.

```mermaid
flowchart LR
  A[Miembro] -->|approve monto exacto| B[USDC]
  B -->|transfer_from| C[Pozo en el contrato]
  C -->|todos aportaron| D[payout al beneficiario de la ronda]
  C -->|vence incompleta| E[refund_round a quienes pagaron]
```

El diagrama también está en [docs/flujo.md](docs/flujo.md).

## Mecánicas implementadas

- [x] `contribute`: cobro con `approve` + `transfer_from`. El contrato es el spender.
- [x] `payout`: fondos guardados en el contrato y pagados según reglas, al beneficiario `members[round.index]`.
- [x] `refund_round`: devolución según condición. Si vence la ronda incompleta, se reembolsa la cuota a quienes pagaron.

## Seguridad

Nadie, incluido el organizador, puede:

- retirar el pozo fuera de `payout` o `refund_round`
- cambiar el beneficiario
- usar un retiro de emergencia
- reinicializar la tanda para cambiar las reglas
- pagar dos veces la misma ronda
- reembolsar una ronda que ya está completa

Los tests de acceso no autorizado cubren: un extraño no puede aportar, una contribución a nombre de otro sin su firma falla, el payout falla si falta un aporte, el reembolso falla antes del vencimiento, un miembro no puede aportar dos veces en la misma ronda, no se puede cobrar sin allowance suficiente, y un segundo `init` falla. Después de cada intento fallido el saldo del contrato permanece igual. También se rechaza un segundo payout de la misma ronda, un reembolso cuando todos ya pagaron, y un aporte después del vencimiento.

## Contrato en Testnet

- Contract ID: `CAVJIY7TDKHMFMF7MMIWVIUTRKKN4FTNWGIXOPX2BUDJZRGWBYGLX3OU`
- Explorador: [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAVJIY7TDKHMFMF7MMIWVIUTRKKN4FTNWGIXOPX2BUDJZRGWBYGLX3OU)
- Token: USDC Testnet, Stellar Asset Contract `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
- Emisor: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- Contrato de la prueba de reembolso: [`CDOYJMIZCPI2C6Y6QRIOERN7VHEZJIUNUADEEACTCLBJQYTBNQ32QTVD`](https://stellar.expert/explorer/testnet/contract/CDOYJMIZCPI2C6Y6QRIOERN7VHEZJIUNUADEEACTCLBJQYTBNQ32QTVD)

## Evidencia en Testnet

| Acción | Hash | Resultado |
| --- | --- | --- |
| Subir WASM | [8ba7d592…](https://stellar.expert/explorer/testnet/tx/8ba7d59263049ef2b3fd452a169fbb8c00722975d96fea3acaa7008c727891e9) | OK |
| Desplegar contrato | [26c5a70a…](https://stellar.expert/explorer/testnet/tx/26c5a70a9ef83b82ef05a095ee278bbf99827e6d03ca4a948ac802e4258a67c2) | OK |
| Inicializar tanda | [a50e706d…](https://stellar.expert/explorer/testnet/tx/a50e706deccf4bc18763187059b7d13b01dfff6a2d9b1abc2144741ecf6620c1) | OK |
| Aprobar cuota, miembro 1 | [1de9997c…](https://stellar.expert/explorer/testnet/tx/1de9997ccf4a66120c001224f9aec7009218eb16a829174a0e2d9a1307b2dd18) | OK |
| Aporte miembro 1 | [6e781c9b…](https://stellar.expert/explorer/testnet/tx/6e781c9b881464cdba9d6f39ba617694d26c380d45f5f49062aeac5d0863573e) | OK |
| Aporte miembro 2 | [aeb8e258…](https://stellar.expert/explorer/testnet/tx/aeb8e258ea08061647bdd415d60d8a9aab7f11f944848b41a2616944e12690cd) | OK |
| Aporte miembro 3 | [9de76f5a…](https://stellar.expert/explorer/testnet/tx/9de76f5afc14b4b4d6ecae676d8e9c9c0226470971a7b684e2328d1c9bdf4720) | OK |
| Payout de la ronda | [4f379c53…](https://stellar.expert/explorer/testnet/tx/4f379c5340c248af97f1ed9efda0d40348d048b0c2413a058ecf7b5b195467bb) | OK |
| Aporte de la ronda siguiente | [c687a208…](https://stellar.expert/explorer/testnet/tx/c687a2083c3729282aad1e99b8e83c6148fedb056f5879d4f6f75e8507b74bbc) | OK |
| Aporte de reembolso, miembro 1 | [5116271e…](https://stellar.expert/explorer/testnet/tx/5116271e476174f44ee55dc75a50d26a8d378bf023be32d64edaf880ff79e4fa) | OK |
| Aporte de reembolso, miembro 2 | [5d611023…](https://stellar.expert/explorer/testnet/tx/5d61102340e2a1bec9777012bee6a332e1a6824289dc88f4a1a331723595dac0) | OK |
| Reembolso de ronda incompleta | [356dd9ac…](https://stellar.expert/explorer/testnet/tx/356dd9ac23a38807ecd6a7c457a00bf897cc50d2faf58a1153c71f33bd834ecf) | OK |
| Contribute de una cuenta ajena | Sin hash: la simulación rechazó el envío con `Error(Contract, #7)` (`NotMember`) | falla esperada |
| Payout antes de que todos paguen | Sin hash: la simulación rechazó el envío con `Error(Contract, #10)` (`NotAllPaid`) | falla esperada |

## Cómo correrlo

Requisitos: Rust con target `wasm32v1-none`, Stellar CLI, Node.js 20+ y Freighter en Testnet.

### Contrato y tests

```bash
cargo test --manifest-path contracts/tanda/Cargo.toml
stellar contract build --manifest-path contracts/tanda/Cargo.toml
```

### Despliegue y datos demo

```bash
bash scripts/deploy.sh
bash scripts/seed.sh
bash scripts/audit-refund.sh
```

`deploy.sh` crea la identidad `deployer`, despliega el contrato, lo inicializa con tres miembros demo y escribe `frontend/.env`.

`seed.sh` abre trustlines de USDC, hace `approve` + `contribute`, ejecuta el payout y deja un aporte visible en el pozo. Las cuentas demo necesitan USDC de Testnet. Si el saldo es cero, pide 20 USDC en [Circle Faucet](https://faucet.circle.com) para Stellar Testnet.

`audit-refund.sh` despliega una tanda de 25 segundos, aporta con dos miembros y ejecuta `refund_round` cuando vence.

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

La app lee `VITE_CONTRACT_ID`, `VITE_TOKEN_ID`, `VITE_RPC_URL` y `VITE_NETWORK_PASSPHRASE`. Si no hay `.env`, usa los IDs públicos de Testnet definidos en `frontend/src/config.ts`. Copia `frontend/.env.example` si quieres sobrescribirlos.

Para usar la tanda desde el navegador, conecta Freighter en Testnet. La tanda desplegada tiene como miembros las cuentas demo; una wallet propia puede ver el estado y la página de transparencia aunque no sea miembro.

## Estructura del repo

```
contracts/tanda/     Contrato Soroban y tests
frontend/            Vite + React + TypeScript
scripts/             deploy.sh, seed.sh y audit-refund.sh
docs/                Diagrama y capturas
```

## Roadmap

- Crear una tanda desde la app, con invitación por dirección.
- Recordatorios de cuota antes del vencimiento.
- Historial por miembro y exportación para el grupo.
- Soporte de más activos emitidos como Stellar Asset Contract.
