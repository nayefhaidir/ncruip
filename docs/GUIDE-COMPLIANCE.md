# Panduan and legacy compliance checklist

The implementation was audited against the extracted requirements in `panduan/3a_Panduan-Admin.pdf`, `3b_Panduan-Owner-Engineer.pdf`, `3c_Panduan-EPC-Contractor.pdf`, and `2_Capture-UI-Dashboard.pdf`.

| Area | Checklist |
|---|---|
| Roles | Admin, Owner/Engineer, EPC Contractor contracts retained |
| Projects | TLK and HJS project selection retained |
| NCR | Document NCR read/create/update/status/approval/files/deletion routes retained |
| CRS | CRS NCR read/create/update/delete/file routes retained |
| Punchlist | Create/follow/status/comment/photo/delete routes retained |
| Meetings | Monthly/weekly meeting, issue, status, and file routes retained |
| DNP | DNP read/write/status/approval/file routes retained |
| Export | Legacy browser export implementation retained in frontend assets |
| File limits | 2 MB module limits and closing PDF limits implemented where documented |
| Session | Browser-close/12-hour session behavior retained conceptually |
| Admin | Password bootstrap, account management, project and role concepts retained |

Open production parity gates:

- Browser-level role/workflow regression for every PDF guide.
- Upload/download binary regression for every module.
- Visual/UI regression against legacy capture guide.
- Independent migration count/hash validation against a fresh Cloudflare export.
