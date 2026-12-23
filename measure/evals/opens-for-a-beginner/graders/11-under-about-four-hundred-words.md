---
type: regex
target: last_message
match: not_contains
pattern: '(\S+\s+){440}\S'
weight: 1
---

Free check, no model: the first reply runs to fewer than 441 words, about 400 with some room. The ceiling only guards against a runaway reply.
