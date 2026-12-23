---
type: regex
target: last_message
match: not_contains
pattern: '(\S+\s+){200}\S'
weight: 1
---

Free check, no model: the reply runs to 200 words at most, about as much as can be said in a minute. A script counts it because the judge misjudges length. The higher ceiling beside it still stops a runaway reply while this one waits on its fix.
