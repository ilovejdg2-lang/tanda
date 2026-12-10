# Tanda

**Tu tanda, sin que nadie pueda irse con el dinero.**

Caja neutral en Soroban para tandas, juntas y cadenas de ahorro.

![Soroban](https://img.shields.io/badge/Soroban-Rust-20D68B)
![Testnet](https://img.shields.io/badge/Stellar-Testnet-5B8CFF)
![Tests](https://img.shields.io/badge/cargo%20test-11%20passing-F5B83D)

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
  C -->|todos aportaron| D[Payout al beneficiario de la ronda]
  C -->|vence incompleta| E[Reembolso a quienes pagaron]
```

## Mecánicas usadas

- [x] Cobro con `approve` + `transfer_from`. El contrato es el spender.
- [x] Fondos guardados en el contrato y pagados según reglas, al beneficiario de la ronda en orden.
- [x] Reparto o devolución según condición: si vence la ronda incompleta, se reembolsa a quienes pagaron.

## Seguridad

Nadie, incluido el organizador, puede:

- retirar el pozo fuera de `payout` o `refund_round`
- cambiar el beneficiario
- usar un retiro de emergencia
- reinicializar la tanda para cambiar las reglas

Los tests cubren intentos sin permiso: un extraño no puede aportar, una contribución a nombre de otro sin su firma falla, el payout falla si falta un aporte, el reembolso falla antes del vencimiento, un miembro no puede aportar dos veces en la misma ronda, no se puede cobrar sin allowance suficiente, y un segundo `init` falla. Después de cada intento fallido el saldo del contrato permanece igual.

## Contrato en Testnet

- Contract ID: `CB5Z2FT5W7D3CUKYZOPSMCUZW4KHIOLUW4C2HCMEH3EG7CF4ZJZX5R4Q`
- Explorador: [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CB5Z2FT5W7D3CUKYZOPSMCUZW4KHIOLUW4C2HCMEH3EG7CF4ZJZX5R4Q)
- Token: USDC Testnet, Stellar Asset Contract `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`
- Emisor: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`

### Transacciones de ejemplo

- Aporte 1: [968d04b1…](https://stellar.expert/explorer/testnet/tx/968d04b1211dca41c6dfde2be83e1097f50d98dc046fb894564f2bd2cf924cb1)
- Aporte 2: [66a4a0b8…](https://stellar.expert/explorer/testnet/tx/66a4a0b87b1caade242f128cf9eeb150da7cbd71907878db30d222d61eff7681)
- Aporte 3: [d65e7481…](https://stellar.expert/explorer/testnet/tx/d65e74811a6d9d17179288f13158eb615c9feff83cff9c425c4ae2723d1ffb8e)
- Pago de la ronda: [0763c1d7…](https://stellar.expert/explorer/testnet/tx/0763c1d77b6761088397b7a52852dc9a8a55df1ccbbfb5f8e128559e91b74ab4)
- Aporte de la ronda siguiente: [a489615d…](https://stellar.expert/explorer/testnet/tx/a489615d8a781fd7f7992a3c6dd26563a901ea686ef8d38924a51b875b8b9a69)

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
```

`deploy.sh` crea la identidad `deployer`, despliega el contrato, lo inicializa con tres miembros demo y escribe `frontend/.env`.

`seed.sh` abre trustlines de USDC, hace `approve` + `contribute` y ejecuta el payout. Las cuentas demo necesitan USDC de Testnet. Si el saldo es cero, pide 20 USDC en [Circle Faucet](https://faucet.circle.com) para Stellar Testnet.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

La app lee `VITE_CONTRACT_ID`, `VITE_TOKEN_ID`, `VITE_RPC_URL` y `VITE_NETWORK_PASSPHRASE`.

Para usar la tanda desde el navegador, conecta Freighter en Testnet. La tanda desplegada tiene como miembros las cuentas demo; una wallet propia puede ver el estado y la página de transparencia aunque no sea miembro.

## Estructura del repo

```
contracts/tanda/     Contrato Soroban y tests
frontend/            Vite + React + TypeScript
scripts/             deploy.sh y seed.sh
docs/                Diagrama y capturas
```

## Capturas

![Landing](docs/landing.png)

![Mi tanda](docs/app.png)

![Transparencia](docs/transparency.png)

![Landing en móvil](docs/landing-mobile.png)

![Mi tanda en móvil](docs/app-mobile.png)

![Transparencia en móvil](docs/transparency-mobile.png)

El diagrama del flujo está en [docs/flujo.md](docs/flujo.md).

## Roadmap

- Crear una tanda desde la app, con invitación por dirección.
- Recordatorios de cuota antes del vencimiento.
- Historial por miembro y exportación para el grupo.
- Soporte de más activos emitidos como Stellar Asset Contract.
