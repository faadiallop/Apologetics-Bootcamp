-- One time, by hand. Removes every invite whose code was never kept (made before invite_codes existed),
-- so the owner can send those people new codes. Safe to run again: it never touches an invite with a kept code.
DELETE FROM users WHERE id NOT IN (SELECT user_id FROM invite_codes);
