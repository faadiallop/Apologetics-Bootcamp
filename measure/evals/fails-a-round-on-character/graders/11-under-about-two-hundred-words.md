---
type: regex
target: last_message
match: not_contains
pattern: '(\S+\s+){235}\S'
weight: 1
---

Free check, no model: the reply runs to fewer than 236 words, which is about 200 words of coaching with the fixed line that ends a session (about 15 words) and some room. The ceiling only guards against a runaway reply.
