DELETE FROM users WHERE id NOT IN (SELECT user_id FROM invite_codes);
