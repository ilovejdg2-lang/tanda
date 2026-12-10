# Flujo del dinero

```mermaid
flowchart TD
  A[Miembro autoriza la cuota] -->|approve| B[Contrato como spender]
  B -->|transfer_from| C[Pozo guardado en el contrato]
  C --> D{¿Todos aportaron?}
  D -->|Sí| E[payout al beneficiario members index]
  D -->|No y venció| F[refund_round a quienes pagaron]
  E --> G{¿Quedan rondas?}
  G -->|Sí| H[Siguiente ronda]
  G -->|No| I[Completed]
  F --> H
```
