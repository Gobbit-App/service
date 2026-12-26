# Contract: log filter test

The test feeds these lines to the `safe` block of the shipped configuration, with `loki.write` replaced by `loki.echo`. `LEAK` stands for personal data.

From `api`:

```text
{"level":"error","component":"http","requestId":"r1","err":{"type":"DrizzleQueryError","message":"Failed query: LEAK params: LEAK","code":"23505","stack":"LEAK"},"msg":"unhandled error"}
{"level":"warn","component":"http","requestId":"r2","path":"/d/LEAK","status":404,"msg":"request"}
{"level":"error","component":"http","requestId":"r3","path":"/d/LEAK","status":503,"msg":"request"}
{"level":"warn","component":"mail","event":"mail.send","outcome":"quota","reason":"cap","requestId":"r4","msg":"mail.send","kind":"LEAK"}
{"level":"info","component":"mail","msg":"LEAK sign-in link"}
{"level":"warn","component":"search","msg":"embed failed: LEAK"}
{"level":"error","component":"x","msg":"to LEAK@example.test"}
{"level":"error","component":"x","msg":"first\nLEAK"}
Error: LEAK plain text crash
DETAIL:  Key (email)=(LEAK) exists
{"level":"error","component":"http","requestId":"?t=LEAK@x.test/<b>zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz","status":500,"msg":"request"}
```

From `db`: `{"level":"error","msg":"LEAK other"}`

Expected: exactly seven lines, in this order, and `LEAK` nowhere except inside the cleaned request id of the last one.

| # | component | msg | other fields |
|---|---|---|---|
| 1 | http | unhandled error | requestId `r1`, errType `DrizzleQueryError`, errCode `23505` |
| 2 | http | request | requestId `r3`, status `503` |
| 3 | mail | mail.send | event `mail.send`, outcome `quota`, reason `cap`, requestId `r4` |
| 4 | search | embed failed | |
| 5 | x | [removed] | |
| 6 | x | first | |
| 7 | http | request | status `500`, requestId: only letters, digits and `-`, 64 characters |
