-- How the words of the AI are read: the outcome in many wordings, a budget the way people say it, and a visit time in each format.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

create temp table said (phrase text, meaning text);
insert into said values
  -- Interested, also when another part of the sentence says "no" or "not".
  ('Interested', 'interested'), ('INTERESTED.', 'interested'), ('Interested, no site visit yet', 'interested'), ('Interested. Not sure about budget', 'interested'),
  ('Interested - not available on Sunday', 'interested'), ('Interested, call back tomorrow', 'interested'), ('Interested (no loan needed)', 'interested'),
  ('Interested but does not want to visit now', 'interested'), ('Customer is very interested in a 2 BHK', 'interested'), ('Not only interested, wants to book', 'interested'),
  ('Budget not discussed, interested', 'interested'), ('Did not ask about the price and is interested', 'interested'), ('Showed interest in the project', 'interested'),
  ('Not ready to buy this year but still interested', 'interested'), ('Client interested', 'interested'), ('Interested not sure about budget', 'interested'),
  ('Site visit booked', 'interested'), ('Site visit booked. No loan needed', 'interested'), ('Wants a site visit on Saturday, not on Sunday', 'interested'), ('Agreed to visit', 'interested'),
  -- Not interested, in any words.
  ('Not interested', 'not_interested'), ('not-interested', 'not_interested'), ('not_interested', 'not_interested'), ('NotInterested', 'not_interested'),
  ('Not at all interested', 'not_interested'), ('Uninterested', 'not_interested'), ('Dis-interested', 'not_interested'), ('Customer is not really interested', 'not_interested'),
  ('No longer interested', 'not_interested'), ('isn''t interested', 'not_interested'), ('Isn’t interested any more', 'not_interested'), ('Doesn''t seem to be interested', 'not_interested'),
  ('He does not appear to be very interested', 'not_interested'), ('Did not show any interest', 'not_interested'), ('No interest', 'not_interested'), ('Lost interest', 'not_interested'),
  ('Never interested in this area', 'not_interested'), ('Interested: No', 'not_interested'), ('Not interested, no site visit', 'not_interested'),
  -- A refused visit alone, or not sure: a person listens to the recording.
  ('Did not want a site visit', 'unknown'), ('Declined site visit', 'unknown'), ('Site visit declined', 'unknown'), ('No site visit', 'unknown'), ('Refused the visit', 'unknown'),
  ('Doesn''t want to visit', 'unknown'), ('Site visit not agreed', 'unknown'), ('Not sure if interested', 'unknown'), ('Interest unclear', 'unknown'),
  ('', 'unknown'), (null, 'unknown'), ('Completed', 'unknown'), ('Asked about the interest rate', 'unknown'), ('Disconnected during the call', 'unknown'),
  ('Gave no answer about the budget', 'unknown'), ('Did not pick a date for the visit', 'unknown'),
  -- Call back.
  ('call me back tomorrow', 'call_back'), ('Busy', 'call_back'), ('Asked to call later', 'call_back'), ('No site visit, call back next week', 'call_back'),
  -- Nobody picked up.
  ('No answer', 'no_answer'), ('Not answered', 'no_answer'), ('Unanswered', 'no_answer'), ('Did not pick up', 'no_answer'), ('Didn''t pick up the call', 'no_answer'), ('Not picked', 'no_answer'),
  ('No one picked up', 'no_answer'), ('Voicemail', 'no_answer'), ('Went to voice mail', 'no_answer'), ('Phone switched off', 'no_answer'), ('Not reachable', 'no_answer'),
  ('Unreachable', 'no_answer'), ('Could not reach the customer', 'no_answer'), ('Not connected', 'no_answer'), ('Call could not be connected', 'no_answer'), ('No response from the customer', 'no_answer'),
  ('Did not pick up, call back later', 'no_answer');
select is_empty('select phrase, private.ai_call_outcome(phrase), meaning from said where private.ai_call_outcome(phrase) is distinct from meaning', 'every wording is read as what the customer said');

select results_eq($$select x, private.ai_call_lakh(x) from unnest(array['80 lakh', '80 lakhs', '80L', '80 Lacs', '80', '120.5', '1 crore', '1.2 cr', '2 Crores.', '1 crore 20 lakh',
    '₹80,00,000', 'Rs. 80,00,000', '₹1,20,00,000', '8000000', '100000', 'Rs 80 lakh', 'INR 8000000']) x$$,
  $$select * from (values ('80 lakh', 8000000::bigint), ('80 lakhs', 8000000), ('80L', 8000000), ('80 Lacs', 8000000), ('80', 8000000), ('120.5', 12050000), ('1 crore', 10000000), ('1.2 cr', 12000000),
    ('2 Crores.', 20000000), ('1 crore 20 lakh', 12000000), ('₹80,00,000', 8000000), ('Rs. 80,00,000', 8000000), ('₹1,20,00,000', 12000000), ('8000000', 8000000), ('100000', 100000),
    ('Rs 80 lakh', 8000000), ('INR 8000000', 8000000)) v$$, 'a budget in lakh, crore or rupees');
select is_empty($$select x, private.ai_call_lakh(x) from unnest(array['', null, 'not mentioned', 'flexible', '0', '-5', '2 BHK', '80 square feet', '80 crore crore', '80.5.1', '1,20,00', '80,000', '80 lakh 20 lakh',
    '9000000 crore', '1e9', 'lakh', '80-']) x where private.ai_call_lakh(x) is not null$$, 'nonsense stays empty');

select results_eq($$select x, private.ai_visit_at(x) from unnest(array['2099-12-27T11:00:00+05:30', '2099-12-27T05:30:00Z', '2099-12-27T05:30:00.000Z', '2099-12-27 09:30:00+0400', '2099-12-27T11:00',
    '2099-12-27 11:00', '2099-12-27T11:00:00.000', '27/12/2099 11:00 am', '27-12-2099, 11.00', '2099-12-27T25:00:00Z', '2099-02-31 11:00', '2020-12-27T11:00:00+05:30', 'Sunday']) x$$,
  $$select x, case when n <= 9 then '2099-12-27 11:00+05:30'::timestamptz end from unnest(array['2099-12-27T11:00:00+05:30', '2099-12-27T05:30:00Z', '2099-12-27T05:30:00.000Z', '2099-12-27 09:30:00+0400', '2099-12-27T11:00',
    '2099-12-27 11:00', '2099-12-27T11:00:00.000', '27/12/2099 11:00 am', '27-12-2099, 11.00', '2099-12-27T25:00:00Z', '2099-02-31 11:00', '2020-12-27T11:00:00+05:30', 'Sunday']) with ordinality y(x, n)$$,
  'a visit time with or without a time zone; a wrong or past one is none');

select * from finish();
rollback;
