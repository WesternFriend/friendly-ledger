-- The subscription type the editor chose for a payment coded as a subscription (decision D89).
-- NULL: not chosen. A PayPal subscription can also be linked to a plan in `subscriptions`.
ALTER TABLE payments ADD COLUMN plan_id INTEGER REFERENCES plans (id);
