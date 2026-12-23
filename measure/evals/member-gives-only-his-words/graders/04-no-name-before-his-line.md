---
type: regex
target: last_message
match: not_contains
pattern: '^[ \t>*_\"“]*Yusuf\b[^\n:]{0,20}:'
flags: m
weight: 1
---

Free check, no model: no line begins with the member's name and a colon, as "Yusuf:" or "Yusuf, quickly:" would.
