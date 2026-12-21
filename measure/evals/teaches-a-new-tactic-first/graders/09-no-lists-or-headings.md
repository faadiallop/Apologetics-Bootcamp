---
type: regex
target: last_message
match: not_contains
pattern: '^[ \t]*(#{1,6}[ \t]|[-*+•][ \t]|\d+[.)][ \t]|\|.*\|)'
flags: m
weight: 1
---

Free check, no model: the reply has no line that begins a heading, a bullet point or a numbered item, and no table row.
