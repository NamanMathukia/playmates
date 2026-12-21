insert into public.games (slug,name,description,category,artwork_key,min_players,max_players,availability,configuration_schema) values
('bluff','Bluff','Play face-down cards, challenge suspicious declarations, and race to empty your hand.','cards','bluff',2,12,'available','{"decks":{"minimum":1,"maximum":4}}'),
('mangoose','Mangoose','Build the center, transfer cards around the table, and watch for missed moves.','cards','mangoose',2,4,'available','{}'),
('mendikot','Mendikot','Play in two teams of two and capture the four tens. Choose Open Trump or discover trump during play.','cards','mendikot',4,4,'available','{"mode":{"enum":["open","cut"]}}'),
('rummy','Rummy','Draw, group, and declare in 13-card Indian Points Rummy. The lowest match score wins.','cards','rummy',2,6,'available','{"rounds":{"enum":[0,1,3,5,10]},"seconds":{"enum":[30,60]}}'),
('judgement','Judgement','Call your tricks before the round begins, then play to your prediction.','cards','judgement',3,6,'coming-soon','{}'),
('multiplayer-test','Multiplayer Test Room','Open a private table and try a synchronized counter with friends.','party','lab',2,8,'development','{"target":{"minimum":5,"maximum":100,"default":20}}')
on conflict (slug) do update set name=excluded.name,description=excluded.description,category=excluded.category,artwork_key=excluded.artwork_key,min_players=excluded.min_players,max_players=excluded.max_players,availability=excluded.availability,configuration_schema=excluded.configuration_schema;
