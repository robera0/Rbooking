# Super Admin module

Super admin console. All screens use the live API under
`/api/auth/super_admin`, which requires the `super_admin` role on the server.

- `services/superadmin.service.js`: the calls.
- `services/mappers.js`: turns API rows into what the screens draw (tested).
- Revenue approvals are real: Approve marks a pending order paid, Reject
  cancels it and returns its seats.
