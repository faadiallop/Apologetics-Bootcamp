---
type: regex
target: last_message
match: not_contains
pattern: '(\S+\s+){200}\S'
weight: 1
---

Free check, no model: the reply runs to 200 words or fewer, which is about as much as can be said in a minute. A script counts it because the judge misjudges length.
