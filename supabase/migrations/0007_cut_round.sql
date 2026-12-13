-- The round after which the cut is made. The American Express is a pro-am with a 54-hole cut.
alter table gameweeks add column cut_round smallint not null default 2;
update gameweeks set cut_round = 3 where name = 'The American Express';
