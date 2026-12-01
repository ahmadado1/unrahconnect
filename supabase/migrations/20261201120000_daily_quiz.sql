-- Daily Islamic Quiz (Premium), version 2: topic days + questions fetched when needed.
--   Mon Quran · Tue Prophets & Seerah · Wed Hajj & Umrah · Thu Fiqh & daily life · Fri Friday special
--   Weekend: a mixed catch-up quiz (only if fewer than 5 quizzes that week).
-- Every question is its own row. The app asks for 10 questions the user has never seen (quiz_next).
-- When a topic runs low, the edge function quiz-refill writes more with AI and checks them.
-- 3 reports from different users hide a question for everyone.
-- Run in the Supabase SQL editor. Safe to run twice.
-- (Replaces the first version: the old tables quiz_sets / quiz_results are not used any more.)

create table if not exists public.quiz_questions (
  id bigserial primary key,
  topic text not null check (topic in ('quran', 'prophets', 'hajj', 'fiqh', 'friday')),
  q text not null,
  options jsonb not null,               -- 4 answers
  answer smallint not null check (answer between 0 and 3),
  explain text not null,
  source text not null default '',
  -- { "fr": { "q", "options": [4], "explain" }, "ar": {...}, ... }
  translations jsonb not null default '{}'::jsonb,
  origin text not null default 'seed' check (origin in ('seed', 'ai', 'admin')),
  status text not null default 'live' check (status in ('live', 'hidden')),
  reports int not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists quiz_questions_unique_q on public.quiz_questions (topic, lower(q));
create index if not exists quiz_questions_topic_live on public.quiz_questions (topic) where status = 'live';
alter table public.quiz_questions enable row level security;
-- No direct reading: the app gets questions only through quiz_next (Premium check inside).

create table if not exists public.quiz_attempts (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null,
  day date not null,                    -- the user's local day
  question_ids bigint[] not null default '{}',
  answers int[] not null default '{}',
  score int not null,
  total int not null,
  completed_at timestamptz not null default now(),
  unique (user_id, day)
);
alter table public.quiz_attempts enable row level security;
drop policy if exists "Own quiz attempts" on public.quiz_attempts;
create policy "Own quiz attempts" on public.quiz_attempts for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.quiz_reports (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id bigint not null references public.quiz_questions(id) on delete cascade,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
alter table public.quiz_reports enable row level security;

-- Premium (or admin / verified agency), same rule as the AI guide.
create or replace function public.quiz_allowed(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select uid is not null and (
    exists (select 1 from public.user_premium where user_id = uid and (premium_until >= current_date or store_until >= now()))
    or exists (select 1 from public.profiles where id = uid and role = 'admin')
    or exists (select 1 from public.agents where (owner_user_id = uid or user_id = uid) and verified = true and coalesce(status, '') <> 'suspended')
  )
$$;
revoke all on function public.quiz_allowed(uuid) from public, anon, authenticated;
grant execute on function public.quiz_allowed(uuid) to service_role;

-- When AI last wrote questions for each topic (at most one batch per topic every 6 hours).
create table if not exists public.quiz_refills (
  id bigserial primary key,
  topic text not null,
  started_at timestamptz not null default now(),
  added int not null default 0,
  note text not null default ''
);
alter table public.quiz_refills enable row level security;

-- 10 questions this user has never answered, for a topic ('mixed' = any weekday topic).
-- Returns { questions: [...], remaining: number of unseen questions left on that topic after these }.
create or replace function public.quiz_next(p_topic text, p_n int default 10)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  n int := least(greatest(coalesce(p_n, 10), 1), 20);
  seen bigint[];
  picked json;
  left_count int;
begin
  if not public.quiz_allowed(uid) then
    raise exception 'premium required';
  end if;
  select coalesce(array_agg(x), '{}') into seen
  from public.quiz_attempts a, unnest(a.question_ids) x
  where a.user_id = uid;

  select count(*) into left_count from public.quiz_questions
  where status = 'live' and not (id = any(seen))
    and (topic = p_topic or (p_topic = 'mixed' and topic <> 'friday'));

  select coalesce(json_agg(json_build_object(
    'id', id, 'q', q, 'options', options, 'answer', answer, 'explain', explain,
    'source', source, 'translations', translations)), '[]'::json)
  into picked
  from (
    select * from public.quiz_questions
    where status = 'live' and not (id = any(seen))
      and (topic = p_topic or (p_topic = 'mixed' and topic <> 'friday'))
    order by random()
    limit n
  ) s;

  return json_build_object('questions', picked, 'remaining', greatest(left_count - n, 0));
end;
$$;
revoke all on function public.quiz_next(text, int) from public, anon;
grant execute on function public.quiz_next(text, int) to authenticated;

-- "This question is wrong": one report per user; 3 reports hide it for everyone.
create or replace function public.quiz_report(p_question bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  total int;
begin
  if uid is null then raise exception 'login'; end if;
  insert into public.quiz_reports (user_id, question_id, reason)
  values (uid, p_question, left(coalesce(p_reason, ''), 300))
  on conflict do nothing;
  select count(*) into total from public.quiz_reports where question_id = p_question;
  update public.quiz_questions
  set reports = total, status = case when total >= 3 then 'hidden' else status end
  where id = p_question;
end;
$$;
revoke all on function public.quiz_report(bigint, text) from public, anon;
grant execute on function public.quiz_report(bigint, text) to authenticated;

-- Admin view: reported questions first (Supabase → Table editor → quiz_questions, filter reports > 0).
-- To bring a hidden question back after fixing it:  update quiz_questions set status = 'live', reports = 0 where id = ...;

insert into public.quiz_questions (topic, q, options, answer, explain, source, origin) values
($q$quran$q$, $q$How many surahs are in the Quran?$q$, $q$["99", "120", "110", "114"]$q$::jsonb, 3, $q$The Quran has 114 surahs, from Al-Fatiha to An-Nas.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah is called "Umm al-Kitab" (the Mother of the Book)?$q$, $q$["Al-Ikhlas", "Al-Fatiha", "Ya-Sin", "Al-Baqarah"]$q$::jsonb, 1, $q$Al-Fatiha is the Mother of the Book and is recited in every rak'ah of every prayer.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$quran$q$, $q$Which is the longest surah of the Quran?$q$, $q$["Aal-Imran", "Al-Baqarah", "An-Nisa", "Al-Kahf"]$q$::jsonb, 1, $q$Al-Baqarah has 286 ayahs, the most of any surah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah is the shortest in the Quran by number of words?$q$, $q$["Al-Falaq", "Al-Ikhlas", "An-Nas", "Al-Kawthar"]$q$::jsonb, 3, $q$Al-Kawthar has only three short ayahs and is the shortest surah.$q$, $q$Quran 108$q$, 'seed'),
($q$quran$q$, $q$In which month was the Quran first revealed?$q$, $q$["Muharram", "Rajab", "Ramadan", "Sha'ban"]$q$::jsonb, 2, $q$"The month of Ramadan in which the Quran was revealed..."$q$, $q$Quran 2:185$q$, 'seed'),
($q$quran$q$, $q$What was the first word revealed of the Quran?$q$, $q$["Alhamdulillah", "Iqra' (Read)", "Bismillah", "Qul (Say)"]$q$::jsonb, 1, $q$The first ayahs revealed were "Read in the name of your Lord who created..."$q$, $q$Quran 96:1$q$, 'seed'),
($q$quran$q$, $q$Which surah does not begin with Bismillah?$q$, $q$["At-Tawbah", "Al-Anfal", "Al-Ikhlas", "Al-Fatiha"]$q$::jsonb, 0, $q$Surah At-Tawbah (Bara'ah) is the only surah that does not begin with Bismillah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$How many prophets are mentioned by name in the Quran?$q$, $q$["25", "313", "12", "40"]$q$::jsonb, 0, $q$25 prophets are named in the Quran, from Adam to Muhammad ﷺ.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah is equal to one third of the Quran in reward?$q$, $q$["Al-Ikhlas", "Ya-Sin", "Al-Fatiha", "Al-Mulk"]$q$::jsonb, 0, $q$The Prophet ﷺ said Surah Al-Ikhlas is equal to a third of the Quran.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$quran$q$, $q$Which ayah is the greatest ayah of the Quran?$q$, $q$["The last ayah of Al-Baqarah", "Ayat al-Kursi", "An ayah of Ya-Sin", "The first ayah of Al-Fatiha"]$q$::jsonb, 1, $q$Ayat al-Kursi (2:255) is the greatest ayah, as the Prophet ﷺ told Ubayy ibn Ka'b.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$quran$q$, $q$How many ayahs are in Surah Al-Fatiha?$q$, $q$["10", "5", "7", "6"]$q$::jsonb, 2, $q$Al-Fatiha is the "seven oft-repeated" ayahs.$q$, $q$Quran 15:87$q$, 'seed'),
($q$quran$q$, $q$Which surah intercedes for its reader and protects from the punishment of the grave?$q$, $q$["Al-Mulk", "Al-Kahf", "Ar-Rahman", "Al-Waqi'ah"]$q$::jsonb, 0, $q$A narration describes Surah Al-Mulk (30 ayahs) interceding for its reader.$q$, $q$Sunan at-Tirmidhi$q$, 'seed'),
($q$quran$q$, $q$Which surah is named after a woman?$q$, $q$["Asiyah", "Khadijah", "Hawwa", "Maryam"]$q$::jsonb, 3, $q$Surah Maryam (19) is the only surah named after a woman, the mother of 'Isa.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which prophet's story does the Quran call "the best of stories"?$q$, $q$["Ibrahim", "Yusuf", "Musa", "Nuh"]$q$::jsonb, 1, $q$Surah Yusuf tells his story from beginning to end as "the best of stories".$q$, $q$Quran 12:3$q$, 'seed'),
($q$quran$q$, $q$How many ayahs are in Surah Al-Ikhlas?$q$, $q$["4", "3", "6", "5"]$q$::jsonb, 0, $q$Al-Ikhlas has 4 ayahs about the Oneness of Allah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Bee"?$q$, $q$["Al-Fil", "Al-'Ankabut", "An-Nahl", "An-Naml"]$q$::jsonb, 2, $q$An-Nahl (16) is The Bee. An-Naml (27) is The Ant.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Elephant"?$q$, $q$["Al-An'am", "Al-Baqarah", "Al-Fil", "Al-'Adiyat"]$q$::jsonb, 2, $q$Surah Al-Fil tells of Abraha's army with the elephant that came to destroy the Ka'bah.$q$, $q$Quran 105$q$, 'seed'),
($q$quran$q$, $q$Which surah contains "Bismillah" twice?$q$, $q$["At-Tawbah", "Al-Baqarah", "Al-Fatiha", "An-Naml"]$q$::jsonb, 3, $q$An-Naml starts with it and also has it in Sulayman's letter: "It is from Sulayman, and it is: In the name of Allah..."$q$, $q$Quran 27:30$q$, 'seed'),
($q$quran$q$, $q$Which surah is named after the Prophet ﷺ?$q$, $q$["Muhammad", "Al-Amin", "Ahmad", "Taha"]$q$::jsonb, 0, $q$Surah 47 is called Muhammad.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Into how many juz is the Quran divided?$q$, $q$["114", "60", "30", "7"]$q$::jsonb, 2, $q$30 juz, which makes reading one juz a day in Ramadan a full khatm.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah repeats "So which of the favours of your Lord would you deny?"$q$, $q$["Ya-Sin", "Al-Waqi'ah", "Al-Mulk", "Ar-Rahman"]$q$::jsonb, 3, $q$The refrain appears 31 times in Surah Ar-Rahman.$q$, $q$Quran 55$q$, 'seed'),
($q$quran$q$, $q$Which surah is named after the Night Journey?$q$, $q$["Al-Layl", "Al-Mi'raj", "Al-Qadr", "Al-Isra"]$q$::jsonb, 3, $q$Surah Al-Isra (17) begins with the Night Journey.$q$, $q$Quran 17:1$q$, 'seed'),
($q$quran$q$, $q$Which surah is named after Prophet Nuh?$q$, $q$["As-Saffat (37)", "Al-Anbiya (21)", "Hud (11)", "Nuh (71)"]$q$::jsonb, 3, $q$Surah 71 is called Nuh and tells of his long call to his people.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah has 286 ayahs?$q$, $q$["Al-A'raf", "Aal-Imran", "An-Nisa", "Al-Baqarah"]$q$::jsonb, 3, $q$Al-Baqarah has 286 ayahs, ending with "Our Lord, do not burden us..."$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which is the last surah of the Quran?$q$, $q$["Al-Kawthar", "Al-Falaq", "Al-Ikhlas", "An-Nas"]$q$::jsonb, 3, $q$An-Nas (114) is the last surah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah comes second in the Quran?$q$, $q$["An-Nisa", "Al-Baqarah", "Aal-Imran", "Al-Fatiha"]$q$::jsonb, 1, $q$Al-Fatiha is first, then Al-Baqarah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Dawn"?$q$, $q$["Al-Falaq", "Al-Fajr", "Ash-Shams", "Ad-Duha"]$q$::jsonb, 1, $q$Al-Fajr (89) begins "By the dawn, and the ten nights..." Al-Falaq means daybreak.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "Iron"?$q$, $q$["As-Saff", "Al-Hijr", "Al-Hadid", "Al-Ma'idah"]$q$::jsonb, 2, $q$Surah Al-Hadid (57) mentions iron, "in which is great strength".$q$, $q$Quran 57:25$q$, 'seed'),
($q$quran$q$, $q$Laylat al-Qadr is better than how many months?$q$, $q$["12", "1000", "100", "70"]$q$::jsonb, 1, $q$"The Night of Decree is better than a thousand months."$q$, $q$Quran 97:3$q$, 'seed'),
($q$quran$q$, $q$Which two surahs are recited together for protection?$q$, $q$["Al-Falaq and An-Nas", "Al-Kafirun and Al-Ikhlas", "Al-Fatiha and Al-Ikhlas", "Al-Mulk and As-Sajdah"]$q$::jsonb, 0, $q$Al-Falaq and An-Nas are the Mu'awwidhatayn, the two surahs of seeking refuge.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$How many ayahs does Surah Al-Kawthar have?$q$, $q$["4", "7", "3", "5"]$q$::jsonb, 2, $q$Al-Kawthar has 3 ayahs.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Spider"?$q$, $q$["An-Nahl", "An-Naml", "Al-'Ankabut", "Al-Fil"]$q$::jsonb, 2, $q$Al-'Ankabut (29) compares false protectors to the weak house of a spider.$q$, $q$Quran 29:41$q$, 'seed'),
($q$quran$q$, $q$Over about how many years was the Quran revealed?$q$, $q$["13", "40", "23", "10"]$q$::jsonb, 2, $q$About 13 years in Makkah and 10 in Madinah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah is mainly about the Battle of Badr?$q$, $q$["Al-Anfal", "Al-Fath", "Al-Hashr", "Al-Ahzab"]$q$::jsonb, 0, $q$Al-Anfal (The Spoils of War) was revealed about Badr and its lessons.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Cow"?$q$, $q$["Al-Fil", "An-Nahl", "Al-An'am", "Al-Baqarah"]$q$::jsonb, 3, $q$Al-Baqarah is named after the cow Bani Isra'il were commanded to slaughter.$q$, $q$Quran 2:67$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Light"?$q$, $q$["Al-Fajr", "An-Nur", "Al-Qamar", "Ash-Shams"]$q$::jsonb, 1, $q$An-Nur (24) contains the famous Ayah of Light.$q$, $q$Quran 24:35$q$, 'seed'),
($q$quran$q$, $q$Which surah begins with "Alif Lam Mim. This is the Book about which there is no doubt"?$q$, $q$["Al-Baqarah", "Aal-Imran", "Luqman", "As-Sajdah"]$q$::jsonb, 0, $q$These are the opening words of Al-Baqarah.$q$, $q$Quran 2:1-2$q$, 'seed'),
($q$quran$q$, $q$How many surahs begin with exactly "Alif Lam Mim"?$q$, $q$["6", "10", "3", "1"]$q$::jsonb, 0, $q$Al-Baqarah, Aal-Imran, Al-'Ankabut, Ar-Rum, Luqman and As-Sajdah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah is named after a wise man who advised his son?$q$, $q$["Luqman", "Nuh", "Ibrahim", "Yusuf"]$q$::jsonb, 0, $q$Luqman told his son: "Do not associate anything with Allah."$q$, $q$Quran 31:13$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Victory"?$q$, $q$["Al-Fajr", "Al-Anfal", "An-Nasr", "Al-Fath"]$q$::jsonb, 3, $q$Al-Fath (48) was revealed after Hudaybiyyah.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Smoke"?$q$, $q$["Az-Zukhruf", "Ad-Dukhan", "Al-Ahqaf", "Al-Jathiyah"]$q$::jsonb, 1, $q$Ad-Dukhan (44) warns of a day when the sky brings a visible smoke.$q$, $q$Quran 44:10$q$, 'seed'),
($q$quran$q$, $q$Which surah begins "Successful indeed are the believers"?$q$, $q$["Al-Mu'minun", "Al-Mumtahanah", "Al-Mujadilah", "Al-Hujurat"]$q$::jsonb, 0, $q$Al-Mu'minun (23) then lists the believers' qualities, starting with humility in prayer.$q$, $q$Quran 23:1-2$q$, 'seed'),
($q$quran$q$, $q$Which caliph sent standard copies of the Quran to the Muslim cities?$q$, $q$["Uthman", "Umar", "Ali", "Abu Bakr"]$q$::jsonb, 0, $q$Abu Bakr had the Quran collected; Uthman sent standard copies to the cities.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$quran$q$, $q$How many times does the full "Bismillahir-Rahmanir-Rahim" appear in the Quran?$q$, $q$["100", "113", "114", "112"]$q$::jsonb, 2, $q$113 surahs begin with it, plus once inside An-Naml.$q$, $q$Quran 27:30$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "Mankind"?$q$, $q$["Al-Insan", "Al-Mu'minun", "Al-Ahzab", "An-Nas"]$q$::jsonb, 3, $q$An-Nas (114). Al-Insan (76) means "Man".$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Pen"?$q$, $q$["Al-'Alaq", "Al-Kahf", "Al-Qalam", "At-Tur"]$q$::jsonb, 2, $q$Al-Qalam (68) begins "Nun. By the pen and what they write."$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Spoils of War"?$q$, $q$["Al-Anfal", "Al-Fath", "Al-Ahzab", "Al-Hashr"]$q$::jsonb, 0, $q$Al-Anfal (8).$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Ant"?$q$, $q$["An-Nahl", "Al-Fil", "Al-'Ankabut", "An-Naml"]$q$::jsonb, 3, $q$An-Naml (27) tells of the ant Sulayman heard.$q$, $q$Quran 27:18$q$, 'seed'),
($q$quran$q$, $q$In which surah is the longest ayah of the Quran?$q$, $q$["Al-An'am", "An-Nisa", "Al-Ma'idah", "Al-Baqarah"]$q$::jsonb, 3, $q$The longest ayah is the ayah of debt (2:282).$q$, $q$Quran 2:282$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Sun"?$q$, $q$["Al-Fajr", "Al-Layl", "Ash-Shams", "Ad-Duha"]$q$::jsonb, 2, $q$Ash-Shams (91) has eleven oaths in a row.$q$, $q$$q$, 'seed'),
($q$quran$q$, $q$Which surah's name means "The Fig"?$q$, $q$["Al-'Alaq", "Az-Zaytun", "At-Tin", "Al-Balad"]$q$::jsonb, 2, $q$At-Tin (95) begins "By the fig and the olive."$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Who was the first prophet?$q$, $q$["Nuh", "Idris", "Adam", "Ibrahim"]$q$::jsonb, 2, $q$Adam (peace be upon him), the father of mankind, was the first prophet.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$In which city was Prophet Muhammad ﷺ born?$q$, $q$["Ta'if", "Jerusalem", "Makkah", "Madinah"]$q$::jsonb, 2, $q$The Prophet ﷺ was born in Makkah in the Year of the Elephant.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$In which cave did the first revelation come to the Prophet ﷺ?$q$, $q$["Cave Hira", "The cave of Uhud", "The cave of the Kahf", "Cave Thawr"]$q$::jsonb, 0, $q$Jibril came to him in Cave Hira on Jabal an-Nur. Cave Thawr is where he hid during the Hijrah.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$What was the name of the Prophet's ﷺ mother?$q$, $q$["Fatimah bint Asad", "Aminah bint Wahb", "Halimah as-Sa'diyyah", "Khadijah bint Khuwaylid"]$q$::jsonb, 1, $q$His mother was Aminah bint Wahb. Halimah was his wet nurse.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which prophet was swallowed by a whale?$q$, $q$["Musa", "Ayyub", "Nuh", "Yunus"]$q$::jsonb, 3, $q$Yunus called out from the belly of the whale: "There is no god but You, glory be to You..."$q$, $q$Quran 21:87$q$, 'seed'),
($q$prophets$q$, $q$Which prophet built the Ka'bah with his son?$q$, $q$["Adam with Shith", "Nuh with Sam", "Dawud with Sulayman", "Ibrahim with Isma'il"]$q$::jsonb, 3, $q$Ibrahim and Isma'il raised the foundations of the House.$q$, $q$Quran 2:127$q$, 'seed'),
($q$prophets$q$, $q$In which year of the Common Era did the Hijrah take place?$q$, $q$["610", "632", "622", "570"]$q$::jsonb, 2, $q$The Hijrah to Madinah was in 622 CE; the Islamic calendar starts from it.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Who travelled with the Prophet ﷺ on the Hijrah?$q$, $q$["Abu Bakr", "Uthman", "Ali", "Umar"]$q$::jsonb, 0, $q$Abu Bakr accompanied him and hid with him in Cave Thawr.$q$, $q$Quran 9:40$q$, 'seed'),
($q$prophets$q$, $q$Which prophet understood the speech of ants and birds?$q$, $q$["Yusuf", "Dawud", "Musa", "Sulayman"]$q$::jsonb, 3, $q$Sulayman smiled when he heard an ant warn the others.$q$, $q$Quran 27:18-19$q$, 'seed'),
($q$prophets$q$, $q$Which prophet built the Ark?$q$, $q$["Nuh", "Lut", "Hud", "Ibrahim"]$q$::jsonb, 0, $q$Nuh built the Ark by Allah's command before the flood.$q$, $q$Quran 11:37$q$, 'seed'),
($q$prophets$q$, $q$Which angel brought the revelation to the prophets?$q$, $q$["Israfil", "Jibril", "Malik", "Mika'il"]$q$::jsonb, 1, $q$Jibril (Gabriel) brought the revelation, including the Quran.$q$, $q$Quran 2:97$q$, 'seed'),
($q$prophets$q$, $q$Near which mountain in Madinah was a famous battle fought?$q$, $q$["Hira", "Thawr", "Arafat", "Uhud"]$q$::jsonb, 3, $q$The Battle of Uhud took place at the foot of Mount Uhud in 3 AH.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which prophet is mentioned by name most often in the Quran?$q$, $q$["Musa", "Muhammad ﷺ", "Nuh", "Ibrahim"]$q$::jsonb, 0, $q$Musa is named more than any other prophet, over 130 times.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Who was the first person to accept Islam?$q$, $q$["Abu Bakr", "Zayd ibn Harithah", "Khadijah", "Ali"]$q$::jsonb, 2, $q$His wife Khadijah believed in him first and supported him with everything she had.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Who looked after the Prophet ﷺ after his mother died?$q$, $q$["His uncle Abu Lahab", "His grandfather Abd al-Muttalib", "His uncle Hamzah", "Abu Bakr"]$q$::jsonb, 1, $q$His grandfather took care of him, then his uncle Abu Talib after his grandfather died.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$On the Night Journey, the Prophet ﷺ was taken from Makkah to which mosque?$q$, $q$["Masjid al-Qiblatayn", "Masjid Quba", "Masjid an-Nabawi", "Masjid al-Aqsa"]$q$::jsonb, 3, $q$"...from al-Masjid al-Haram to al-Masjid al-Aqsa."$q$, $q$Quran 17:1$q$, 'seed'),
($q$prophets$q$, $q$To which prophet was the Zabur given?$q$, $q$["Dawud", "Sulayman", "'Isa", "Musa"]$q$::jsonb, 0, $q$"...and to Dawud We gave the Zabur."$q$, $q$Quran 4:163$q$, 'seed'),
($q$prophets$q$, $q$Which book was given to Prophet Musa?$q$, $q$["The Injil", "The Zabur", "The Suhuf of Ibrahim", "The Tawrah"]$q$::jsonb, 3, $q$The Tawrah (Torah) was revealed to Musa.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which book was given to Prophet 'Isa?$q$, $q$["The Quran", "The Zabur", "The Tawrah", "The Injil"]$q$::jsonb, 3, $q$The Injil (Gospel) was given to 'Isa.$q$, $q$Quran 5:46$q$, 'seed'),
($q$prophets$q$, $q$What was Madinah's old name?$q$, $q$["Bakkah", "Yathrib", "Ta'if", "Khaybar"]$q$::jsonb, 1, $q$Madinah was called Yathrib before the Hijrah.$q$, $q$Quran 33:13$q$, 'seed'),
($q$prophets$q$, $q$Which was the first mosque built by the Prophet ﷺ?$q$, $q$["Masjid Quba", "Masjid al-Jumu'ah", "Masjid al-Qiblatayn", "Masjid an-Nabawi"]$q$::jsonb, 0, $q$He built Masjid Quba on arriving near Madinah during the Hijrah.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which prophet was thrown into a fire that Allah made cool?$q$, $q$["Musa", "Yusuf", "'Isa", "Ibrahim"]$q$::jsonb, 3, $q$"O fire, be coolness and safety upon Ibrahim."$q$, $q$Quran 21:69$q$, 'seed'),
($q$prophets$q$, $q$Which prophet is known for his great patience in illness?$q$, $q$["Yunus", "Ya'qub", "Ayyub", "Lut"]$q$::jsonb, 2, $q$Ayyub remained patient through long illness and loss, and Allah restored him.$q$, $q$Quran 38:44$q$, 'seed'),
($q$prophets$q$, $q$Who was the first caliph after the Prophet ﷺ?$q$, $q$["Abu Bakr", "Ali", "Umar", "Uthman"]$q$::jsonb, 0, $q$Abu Bakr as-Siddiq led the Muslims after the Prophet ﷺ died.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which companion was known as "Al-Faruq"?$q$, $q$["Umar ibn al-Khattab", "Uthman ibn Affan", "Abu Bakr", "Khalid ibn al-Walid"]$q$::jsonb, 0, $q$Umar was called Al-Faruq, the one who distinguishes truth from falsehood.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$To which prophet did Allah give a staff that turned into a snake?$q$, $q$["Dawud", "Musa", "Harun", "Sulayman"]$q$::jsonb, 1, $q$Musa's staff became a moving snake before Fir'awn.$q$, $q$Quran 20:20$q$, 'seed'),
($q$prophets$q$, $q$Which prophet did Allah raise up to Him, and who will return before the Last Day?$q$, $q$["Yahya", "'Isa", "Idris", "Ilyas"]$q$::jsonb, 1, $q$'Isa was not killed or crucified; Allah raised him up, and he will return.$q$, $q$Quran 4:157-158$q$, 'seed'),
($q$prophets$q$, $q$How old was the Prophet ﷺ when the revelation began?$q$, $q$["25", "30", "53", "40"]$q$::jsonb, 3, $q$The first revelation came when he was forty.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Besides the Prophet ﷺ, who are buried in his room in Masjid an-Nabawi?$q$, $q$["Uthman and Ali", "Khadijah and Fatimah", "Abu Bakr and Umar", "Hamzah and Abbas"]$q$::jsonb, 2, $q$Abu Bakr and Umar are buried beside him.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which prophet was sent to the people of 'Ad?$q$, $q$["Lut", "Salih", "Shu'ayb", "Hud"]$q$::jsonb, 3, $q$Hud was sent to 'Ad; Salih was sent to Thamud.$q$, $q$Quran 7:65$q$, 'seed'),
($q$prophets$q$, $q$Which prophet was given a she-camel as a sign for his people?$q$, $q$["Shu'ayb", "Hud", "Salih", "Musa"]$q$::jsonb, 2, $q$The people of Thamud killed the she-camel and were destroyed.$q$, $q$Quran 11:64$q$, 'seed'),
($q$prophets$q$, $q$What was the first major battle of the Muslims?$q$, $q$["Uhud", "Hunayn", "Badr", "Khandaq"]$q$::jsonb, 2, $q$Badr, in Ramadan 2 AH, when 313 Muslims faced a much larger army.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Who was the father of Prophet Yahya?$q$, $q$["Dawud", "Ya'qub", "Imran", "Zakariyya"]$q$::jsonb, 3, $q$Allah gave Zakariyya his son Yahya in old age.$q$, $q$Quran 19:7$q$, 'seed'),
($q$prophets$q$, $q$Which prophet was the son of Dawud?$q$, $q$["Yusuf", "Yahya", "Sulayman", "Harun"]$q$::jsonb, 2, $q$"And Sulayman inherited Dawud."$q$, $q$Quran 27:16$q$, 'seed'),
($q$prophets$q$, $q$What was the peace treaty with Quraysh in 6 AH called?$q$, $q$["The Treaty of Hudaybiyyah", "The Treaty of Ta'if", "The Pledge of Aqabah", "The Constitution of Madinah"]$q$::jsonb, 0, $q$Allah called it "a clear victory".$q$, $q$Quran 48:1$q$, 'seed'),
($q$prophets$q$, $q$In which year AH was Makkah opened to the Muslims?$q$, $q$["8 AH", "10 AH", "2 AH", "5 AH"]$q$::jsonb, 0, $q$The Conquest of Makkah was in Ramadan 8 AH.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Who was the father of Prophet Yusuf?$q$, $q$["Isma'il", "Ya'qub", "Ibrahim", "Ishaq"]$q$::jsonb, 1, $q$Yusuf was the son of Ya'qub, son of Ishaq, son of Ibrahim.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Prophet Ya'qub is also called by which name?$q$, $q$["Dhul-Kifl", "Kalimullah", "Al-Khalil", "Isra'il"]$q$::jsonb, 3, $q$Ya'qub is Isra'il; his descendants are Bani Isra'il.$q$, $q$Quran 3:93$q$, 'seed'),
($q$prophets$q$, $q$Which daughter of the Prophet ﷺ married Ali?$q$, $q$["Zaynab", "Ruqayyah", "Fatimah", "Umm Kulthum"]$q$::jsonb, 2, $q$Fatimah married Ali; their sons were Al-Hasan and Al-Husayn.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which prophet did Allah teach the names of all things?$q$, $q$["Idris", "Adam", "Sulayman", "Nuh"]$q$::jsonb, 1, $q$"And He taught Adam the names, all of them."$q$, $q$Quran 2:31$q$, 'seed'),
($q$prophets$q$, $q$Which prophet asked Allah to show him how He gives life to the dead, and was shown four birds?$q$, $q$["Zakariyya", "'Uzayr", "Musa", "Ibrahim"]$q$::jsonb, 3, $q$"...so that my heart may be at rest."$q$, $q$Quran 2:260$q$, 'seed'),
($q$prophets$q$, $q$Which companion was called "the Trustworthy one of this Ummah"?$q$, $q$["Sa'd ibn Abi Waqqas", "Bilal", "Abu Bakr", "Abu Ubaydah ibn al-Jarrah"]$q$::jsonb, 3, $q$The Prophet ﷺ said: "Every nation has a trustworthy one, and ours is Abu Ubaydah."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$prophets$q$, $q$What were people in Makkah calling the Prophet ﷺ before prophethood?$q$, $q$["Al-Amin (the Trustworthy)", "Dhun-Nurayn", "As-Siddiq", "Al-Faruq"]$q$::jsonb, 0, $q$Even his enemies trusted him with their valuables.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which companion is the only one named in the Quran?$q$, $q$["Umar", "Abu Bakr", "Zayd ibn Harithah", "Bilal"]$q$::jsonb, 2, $q$Zayd is named in Surah Al-Ahzab.$q$, $q$Quran 33:37$q$, 'seed'),
($q$prophets$q$, $q$Which prophet's town was turned upside down for its evil deeds?$q$, $q$["Salih", "Hud", "Shu'ayb", "Lut"]$q$::jsonb, 3, $q$"We made its highest part its lowest."$q$, $q$Quran 11:82$q$, 'seed'),
($q$prophets$q$, $q$According to a hadith in Sahih Muslim, which prophet worked as a carpenter?$q$, $q$["Idris", "Nuh", "Zakariyya", "Yusuf"]$q$::jsonb, 2, $q$The Prophet ﷺ said Zakariyya was a carpenter.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$prophets$q$, $q$In which city did the Prophet ﷺ pass away?$q$, $q$["Madinah", "Makkah", "Jerusalem", "Ta'if"]$q$::jsonb, 0, $q$He passed away in Madinah in 11 AH, in Aishah's room.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$For about how many years did the Prophet ﷺ live in Madinah?$q$, $q$["5", "13", "23", "10"]$q$::jsonb, 3, $q$He lived in Madinah from the Hijrah until he passed away, about ten years.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$Which prophet was a king and the father of Sulayman?$q$, $q$["Talut", "Harun", "Dawud", "Yusuf"]$q$::jsonb, 2, $q$Dawud defeated Jalut and was given kingship and wisdom.$q$, $q$Quran 2:251$q$, 'seed'),
($q$prophets$q$, $q$Which uncle protected the Prophet ﷺ but did not accept Islam?$q$, $q$["Al-Abbas", "Hamzah", "Abu Lahab", "Abu Talib"]$q$::jsonb, 3, $q$Abu Talib protected him until his death. Abu Lahab was an enemy.$q$, $q$$q$, 'seed'),
($q$prophets$q$, $q$The "Year of Sorrow" was the year the Prophet ﷺ lost which two people?$q$, $q$["Abu Bakr and Umar", "Khadijah and Abu Talib", "Aminah and Abd al-Muttalib", "Hamzah and Ja'far"]$q$::jsonb, 1, $q$Both passed away in the same year, a few years before the Hijrah.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$How many times do pilgrims walk around the Ka'bah in Tawaf?$q$, $q$["10", "3", "5", "7"]$q$::jsonb, 3, $q$Tawaf is seven rounds around the Ka'bah, starting and ending at the Black Stone.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$Sa'i is walked between which two hills?$q$, $q$["Hira and Nur", "Uhud and Thawr", "Arafah and Mina", "Safa and Marwah"]$q$::jsonb, 3, $q$Pilgrims walk between Safa and Marwah, remembering Hajar's search for water for Isma'il.$q$, $q$Quran 2:158$q$, 'seed'),
($q$hajj$q$, $q$What is the blessed well inside the Masjid al-Haram area called?$q$, $q$["Aris", "Zamzam", "Badr", "Ruma"]$q$::jsonb, 1, $q$Zamzam sprang up for Hajar and her son Isma'il and still flows today.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What is the sacred state a pilgrim enters before Umrah called?$q$, $q$["I'tikaf", "Talbiyah", "Ihram", "Tawaf"]$q$::jsonb, 2, $q$Ihram is the state of consecration, entered with the intention and the Talbiyah before the Miqat.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$Where do pilgrims stand on the 9th of Dhul-Hijjah?$q$, $q$["Muzdalifah", "Masjid al-Haram", "Mina", "Arafah"]$q$::jsonb, 3, $q$Standing at Arafah is the heart of Hajj: "Hajj is Arafah."$q$, $q$Sunan at-Tirmidhi$q$, 'seed'),
($q$hajj$q$, $q$What do men do to finish their Umrah?$q$, $q$["Kiss the Black Stone", "Shave or shorten their hair", "Drink Zamzam", "Pray 4 rak'ahs"]$q$::jsonb, 1, $q$Umrah ends with halq (shaving) or taqsir (shortening). Women cut a fingertip's length.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$At which point does each round of Tawaf begin?$q$, $q$["The Black Stone", "The Yemeni Corner", "Maqam Ibrahim", "The door of the Ka'bah"]$q$::jsonb, 0, $q$Each round starts and ends in line with the Black Stone (al-Hajar al-Aswad).$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What is a Miqat?$q$, $q$["The place where pebbles are thrown", "A boundary where pilgrims must enter ihram", "A gate of Masjid al-Haram", "A mosque in Mina"]$q$::jsonb, 1, $q$Pilgrims for Hajj or Umrah may not pass the Miqat without being in ihram.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$hajj$q$, $q$In which mosque is the Rawdah?$q$, $q$["Masjid Quba", "Masjid al-Aqsa", "Masjid an-Nabawi", "Masjid al-Haram"]$q$::jsonb, 2, $q$"Between my house and my pulpit is a garden from the gardens of Paradise."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$hajj$q$, $q$On which date is the Day of Arafah?$q$, $q$["27 Ramadan", "9 Dhul-Hijjah", "1 Shawwal", "10 Dhul-Hijjah"]$q$::jsonb, 1, $q$Arafah is the 9th; Eid al-Adha is the 10th of Dhul-Hijjah.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$Throwing pebbles at the Jamarat follows the example of which prophet?$q$, $q$["Yusuf", "Ibrahim", "Musa", "Nuh"]$q$::jsonb, 1, $q$It recalls Ibrahim, who rejected Shaytan's whispers.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$For whom did the Zamzam spring first appear?$q$, $q$["Hajar and her baby Isma'il", "Abd al-Muttalib", "Ibrahim", "Adam and Hawwa"]$q$::jsonb, 0, $q$It sprang up for Hajar and Isma'il; Abd al-Muttalib later re-dug the well.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$hajj$q$, $q$How many times do pilgrims go between Safa and Marwah?$q$, $q$["14", "3", "7", "5"]$q$::jsonb, 2, $q$Sa'i is 7 laps: Safa to Marwah is one, Marwah back to Safa is two, ending at Marwah.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What is Tawaf al-Wada'?$q$, $q$["The Tawaf of Eid", "The first Tawaf on arrival", "The farewell Tawaf before leaving Makkah", "A Tawaf done at night"]$q$::jsonb, 2, $q$Pilgrims finish their time in Makkah with a farewell Tawaf.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$hajj$q$, $q$Which dates are the Days of Tashriq?$q$, $q$["The last 3 nights of Ramadan", "1, 2 and 3 Shawwal", "11, 12 and 13 Dhul-Hijjah", "8, 9 and 10 Dhul-Hijjah"]$q$::jsonb, 2, $q$The Days of Tashriq follow Eid al-Adha; pilgrims stay in Mina and stone the Jamarat.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What is the cloth covering the Ka'bah called?$q$, $q$["The Kiswah", "The Minbar", "The Mihrab", "The Ihram"]$q$::jsonb, 0, $q$The black Kiswah, embroidered with gold, is replaced every year.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$After Arafah, where do Hajj pilgrims spend the night?$q$, $q$["Muzdalifah", "Madinah", "Makkah", "Mina"]$q$::jsonb, 0, $q$Pilgrims leave Arafah after sunset and spend the night at Muzdalifah.$q$, $q$Quran 2:198$q$, 'seed'),
($q$hajj$q$, $q$In which month is Hajj performed?$q$, $q$["Dhul-Hijjah", "Shawwal", "Muharram", "Ramadan"]$q$::jsonb, 0, $q$The rites of Hajj take place on 8-13 Dhul-Hijjah.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What is the hill at Arafah where many pilgrims gather called?$q$, $q$["Jabal ar-Rahmah", "Jabal Uhud", "Jabal an-Nur", "Jabal Thawr"]$q$::jsonb, 0, $q$Jabal ar-Rahmah (the Mount of Mercy) is in the plain of Arafah; all of Arafah is a place of standing.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$How does the Talbiyah begin?$q$, $q$["Labbayk Allahumma labbayk", "Bismillah, Allahu akbar", "Subhana Rabbiyal A'la", "Allahu akbar, Allahu akbar"]$q$::jsonb, 0, $q$"Here I am, O Allah, here I am..." said from entering ihram.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$hajj$q$, $q$When can Umrah be performed?$q$, $q$["Only in Dhul-Hijjah", "At any time of the year", "Only on Fridays", "Only in Ramadan"]$q$::jsonb, 1, $q$Umrah can be done any time; Umrah in Ramadan equals Hajj in reward.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$hajj$q$, $q$Where did the Prophet ﷺ give his Farewell Sermon?$q$, $q$["Arafah", "Madinah", "Ta'if", "Mina"]$q$::jsonb, 0, $q$He addressed the pilgrims at Arafah during his only Hajj in 10 AH.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$hajj$q$, $q$How many times did the Prophet ﷺ perform Hajj after the Hijrah?$q$, $q$["Twice", "Three times", "Every year", "Once"]$q$::jsonb, 3, $q$He performed one Hajj, the Farewell Hajj, in 10 AH.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What does a pilgrim doing Umrah do first on entering Masjid al-Haram?$q$, $q$["Pray Duha", "Drink Zamzam", "Sa'i", "Tawaf"]$q$::jsonb, 3, $q$Umrah is: ihram, then Tawaf, then Sa'i, then shaving or shortening.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$What is the semicircular area next to the Ka'bah called?$q$, $q$["Hijr Isma'il (Al-Hatim)", "The Mas'a", "Maqam Ibrahim", "The Multazam"]$q$::jsonb, 0, $q$It is part of the Ka'bah, so Tawaf goes around the outside of it.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$hajj$q$, $q$Which of these may a man NOT wear in ihram?$q$, $q$["A cap covering his head", "Sandals", "A wristwatch", "Glasses"]$q$::jsonb, 0, $q$Men may not cover their heads or wear stitched, fitted clothes in ihram.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$hajj$q$, $q$Which of these is forbidden for everyone in ihram?$q$, $q$["Drinking Zamzam", "Taking a shower", "Sleeping", "Applying perfume"]$q$::jsonb, 3, $q$Perfume, cutting hair or nails, hunting and marital relations are forbidden in ihram.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$How many main Miqat stations are there?$q$, $q$["7", "5", "3", "10"]$q$::jsonb, 1, $q$Dhul-Hulayfah, Al-Juhfah, Qarn al-Manazil, Yalamlam and Dhat 'Irq.$q$, $q$$q$, 'seed'),
($q$hajj$q$, $q$Which Miqat do pilgrims coming from Madinah use?$q$, $q$["Qarn al-Manazil", "Yalamlam", "Dhat 'Irq", "Dhul-Hulayfah (Abyar Ali)"]$q$::jsonb, 3, $q$Dhul-Hulayfah, just outside Madinah, is the farthest Miqat from Makkah.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$How many obligatory prayers are there each day?$q$, $q$["7", "5", "3", "4"]$q$::jsonb, 1, $q$Fajr, Dhuhr, Asr, Maghrib and Isha: five prayers made obligatory on the Night Journey.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$Which obligatory prayer has 2 rak'ahs?$q$, $q$["Fajr", "Dhuhr", "Maghrib", "Isha"]$q$::jsonb, 0, $q$Fajr is 2 rak'ahs, Maghrib 3, and Dhuhr, Asr and Isha 4 each.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is the second call made just before the prayer begins?$q$, $q$["Adhan", "Takbir", "Iqamah", "Tasbih"]$q$::jsonb, 2, $q$The Adhan announces the prayer time; the Iqamah is called when the prayer is about to start.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$Before the Ka'bah, which direction did Muslims face in prayer?$q$, $q$["Mount Sinai", "Masjid an-Nabawi", "Masjid al-Aqsa", "Masjid Quba"]$q$::jsonb, 2, $q$Muslims faced Masjid al-Aqsa until the Qiblah was changed to the Ka'bah.$q$, $q$Quran 2:144$q$, 'seed'),
($q$fiqh$q$, $q$How many rak'ahs does the Maghrib prayer have?$q$, $q$["2", "3", "5", "4"]$q$::jsonb, 1, $q$Maghrib is the only obligatory prayer with 3 rak'ahs.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$Which prayer's time begins just after the sun passes its highest point?$q$, $q$["Maghrib", "Fajr", "Asr", "Dhuhr"]$q$::jsonb, 3, $q$Dhuhr begins once the sun has passed its zenith.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$Which surah must be recited in every rak'ah of the prayer?$q$, $q$["Al-Kawthar", "An-Nas", "Al-Ikhlas", "Al-Fatiha"]$q$::jsonb, 3, $q$"There is no prayer for the one who does not recite the Opening of the Book."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$Which of these breaks wudu?$q$, $q$["Speaking", "Walking", "Drinking water", "Using the toilet"]$q$::jsonb, 3, $q$Relieving oneself breaks wudu; eating, drinking, speaking and walking do not.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$How many prostrations (sajdahs) are in each rak'ah?$q$, $q$["2", "3", "4", "1"]$q$::jsonb, 0, $q$Every rak'ah has two sajdahs with a short sitting between them.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is the first pillar of Islam?$q$, $q$["Hajj", "Salah", "The Shahadah", "Zakah"]$q$::jsonb, 2, $q$Islam is built on five: the Shahadah, prayer, zakah, Hajj and fasting Ramadan.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$How many pillars does Islam have?$q$, $q$["6", "7", "3", "5"]$q$::jsonb, 3, $q$Islam has five pillars. (Iman has six.)$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$What share of savings held for a full year is paid as zakah?$q$, $q$["10%", "20%", "5%", "2.5%"]$q$::jsonb, 3, $q$Zakah on money is 2.5% once it reaches the nisab and a lunar year passes.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is the night prayer in congregation during Ramadan called?$q$, $q$["Witr", "Tarawih", "Duha", "Tahajjud"]$q$::jsonb, 1, $q$Tarawih is prayed after Isha in the nights of Ramadan.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is the meal before dawn on a fasting day called?$q$, $q$["Suhur", "Walimah", "Iftar", "Aqiqah"]$q$::jsonb, 0, $q$"Take suhur, for in suhur there is blessing."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$Which prayer has no ruku' and no sujud?$q$, $q$["Eid prayer", "Witr", "Tarawih", "The funeral prayer (Janazah)"]$q$::jsonb, 3, $q$Janazah is prayed standing, with takbirs, Al-Fatiha, salawat and du'a for the deceased.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$How many takbirs are in the funeral prayer?$q$, $q$["4", "2", "7", "3"]$q$::jsonb, 0, $q$The funeral prayer is four takbirs, as the Prophet ﷺ prayed it.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$Sujud as-sahw is done for what?$q$, $q$["Reciting an ayah of prostration", "A mistake made in prayer", "Thanking Allah for good news", "Asking for rain"]$q$::jsonb, 1, $q$Sujud as-sahw makes up for forgetfulness in prayer, like missing the first tashahhud.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is the smallest number of rak'ahs for Witr?$q$, $q$["1", "3", "5", "2"]$q$::jsonb, 0, $q$Witr can be a single rak'ah; it is an odd number.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$fiqh$q$, $q$Which Eid comes right after Ramadan?$q$, $q$["Eid al-Fitr", "Eid al-Ghadir", "Mawlid", "Eid al-Adha"]$q$::jsonb, 0, $q$Eid al-Fitr is on 1 Shawwal, after the month of fasting.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$How many rak'ahs is the Eid prayer?$q$, $q$["2", "1", "3", "4"]$q$::jsonb, 0, $q$The Eid prayer is two rak'ahs with extra takbirs, followed by a khutbah.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$Fasting on which day of Muharram is especially recommended?$q$, $q$["The 10th (Ashura)", "The 27th", "The 1st", "The 15th"]$q$::jsonb, 0, $q$Fasting Ashura expiates the sins of the previous year.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$fiqh$q$, $q$What should a Muslim say after sneezing?$q$, $q$["Alhamdulillah", "Astaghfirullah", "SubhanAllah", "Bismillah"]$q$::jsonb, 0, $q$The one who sneezes says Alhamdulillah; the listener replies Yarhamuk-Allah.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$fiqh$q$, $q$How many rak'ahs is the Asr prayer?$q$, $q$["2", "3", "4", "5"]$q$::jsonb, 2, $q$Asr is four rak'ahs.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$Tayammum is done with what when no water is available?$q$, $q$["Clean earth or dust", "A wet cloth", "Perfume", "Sand from the sea only"]$q$::jsonb, 0, $q$"...then seek clean earth and wipe your faces and hands."$q$, $q$Quran 5:6$q$, 'seed'),
($q$fiqh$q$, $q$How many sunnah rak'ahs are prayed before Fajr?$q$, $q$["4", "None", "2", "1"]$q$::jsonb, 2, $q$"The two rak'ahs of Fajr are better than the world and all it contains."$q$, $q$Sahih Muslim$q$, 'seed'),
($q$fiqh$q$, $q$How many rak'ahs is the Isha prayer?$q$, $q$["3", "4", "2", "5"]$q$::jsonb, 1, $q$Isha is four rak'ahs.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$When is the Duha prayer prayed?$q$, $q$["After Isha", "Before Fajr", "After Asr", "After sunrise, before Dhuhr"]$q$::jsonb, 3, $q$Duha is from when the sun has risen a little until shortly before Dhuhr.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is the qunut?$q$, $q$["The sitting between two sajdahs", "The call before the prayer", "A du'a made while standing in prayer", "A type of sajdah"]$q$::jsonb, 2, $q$Qunut is a supplication, for example in Witr.$q$, $q$$q$, 'seed'),
($q$fiqh$q$, $q$What is sujud at-tilawah?$q$, $q$["Prostrating when reciting certain ayahs", "The last sajdah of a prayer", "Prostrating to thank Allah", "Prostrating after a mistake"]$q$::jsonb, 0, $q$Some ayahs of the Quran are marked for a prostration of recitation.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$Which surah is recommended to read on Friday?$q$, $q$["Al-Mulk", "Ya-Sin", "Al-Waqi'ah", "Al-Kahf"]$q$::jsonb, 3, $q$Whoever reads Al-Kahf on Friday will have a light between the two Fridays.$q$, $q$Al-Hakim / Al-Bayhaqi$q$, 'seed'),
($q$friday$q$, $q$Which surah of the Quran is named after Friday?$q$, $q$["Ad-Duha", "Al-Kahf", "Al-Fajr", "Al-Jumu'ah"]$q$::jsonb, 3, $q$Surah Al-Jumu'ah (62) contains the command to hasten to the Friday prayer.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$On which day was Adam created?$q$, $q$["Monday", "Thursday", "Saturday", "Friday"]$q$::jsonb, 3, $q$"The best day on which the sun rises is Friday. On it Adam was created..."$q$, $q$Sahih Muslim$q$, 'seed'),
($q$friday$q$, $q$Which prayer takes the place of Dhuhr on Friday for those who attend?$q$, $q$["Jumu'ah", "Asr", "Eid", "Duha"]$q$::jsonb, 0, $q$Jumu'ah is prayed at Dhuhr time instead of Dhuhr.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$How many rak'ahs is the Jumu'ah prayer?$q$, $q$["2", "4", "1", "3"]$q$::jsonb, 0, $q$Jumu'ah is two rak'ahs, after the khutbah.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$What comes before the Jumu'ah prayer?$q$, $q$["Salat al-Istisqa", "Tarawih", "The khutbah (sermon)", "The Eid takbirs"]$q$::jsonb, 2, $q$The imam gives the khutbah, then leads two rak'ahs.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$Which of these is recommended before going to Jumu'ah?$q$, $q$["Staying home until the khutbah ends", "Giving the adhan yourself", "Fasting", "Taking a ghusl"]$q$::jsonb, 3, $q$"When one of you comes to Jumu'ah, let him take a bath."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$What should we send more of on Friday?$q$, $q$["Complaints", "Salawat upon the Prophet ﷺ", "Text messages", "Gifts"]$q$::jsonb, 1, $q$"Send much salawat upon me on Friday, for it is presented to me."$q$, $q$Sunan Abu Dawud$q$, 'seed'),
($q$friday$q$, $q$When do many scholars say the hour of accepted du'a on Friday is?$q$, $q$["During Duha", "At midnight", "The last hour before Maghrib", "Right after Fajr"]$q$::jsonb, 2, $q$There is an hour on Friday when du'a is answered; many scholars say it is the last hour after Asr.$q$, $q$Sunan Abu Dawud$q$, 'seed'),
($q$friday$q$, $q$How long did the young men sleep in the cave?$q$, $q$["100 years", "40 years", "309 years", "1000 years"]$q$::jsonb, 2, $q$"They stayed in their cave three hundred years and added nine."$q$, $q$Quran 18:25$q$, 'seed'),
($q$friday$q$, $q$Which of these stories is NOT in Surah Al-Kahf?$q$, $q$["Yusuf and his brothers", "Musa and Al-Khidr", "Dhul-Qarnayn", "The People of the Cave"]$q$::jsonb, 0, $q$Al-Kahf has the People of the Cave, the two gardens, Musa and Al-Khidr, and Dhul-Qarnayn.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$Which prophet travelled to learn from Al-Khidr?$q$, $q$["Yunus", "Sulayman", "Musa", "Ibrahim"]$q$::jsonb, 2, $q$Musa journeyed to the meeting of the two seas to learn from him.$q$, $q$Quran 18:60-65$q$, 'seed'),
($q$friday$q$, $q$What did Al-Khidr do first on the journey with Musa?$q$, $q$["Made a hole in a boat", "Built a mosque", "Rebuilt a wall", "Fed the poor"]$q$::jsonb, 0, $q$He damaged the boat to save it from a king who seized every good boat.$q$, $q$Quran 18:71, 79$q$, 'seed'),
($q$friday$q$, $q$Which animal was with the People of the Cave?$q$, $q$["A camel", "A dog", "A cat", "A horse"]$q$::jsonb, 1, $q$"...and their dog stretching its forelegs at the entrance."$q$, $q$Quran 18:18$q$, 'seed'),
($q$friday$q$, $q$Dhul-Qarnayn built a barrier against whom?$q$, $q$["The Romans", "Ya'juj and Ma'juj", "Fir'awn's army", "The people of 'Ad"]$q$::jsonb, 1, $q$He built a barrier of iron and copper.$q$, $q$Quran 18:94-97$q$, 'seed'),
($q$friday$q$, $q$Memorising the first ten ayahs of Al-Kahf protects from what?$q$, $q$["The Dajjal", "Bad dreams", "Illness", "Poverty"]$q$::jsonb, 0, $q$"Whoever memorises the first ten ayahs of Surah Al-Kahf will be protected from the Dajjal."$q$, $q$Sahih Muslim$q$, 'seed'),
($q$friday$q$, $q$When the call to Jumu'ah is made, what does the Quran tell us to leave?$q$, $q$["Food", "Trade", "Travel", "Sleep"]$q$::jsonb, 1, $q$"...hasten to the remembrance of Allah and leave trade."$q$, $q$Quran 62:9$q$, 'seed'),
($q$friday$q$, $q$Which is the best day of the week on which the sun rises?$q$, $q$["Friday", "Thursday", "Monday", "Saturday"]$q$::jsonb, 0, $q$The Prophet ﷺ said the best day on which the sun rises is Friday.$q$, $q$Sahih Muslim$q$, 'seed'),
($q$friday$q$, $q$On which day will the Hour (Day of Judgment) begin?$q$, $q$["Saturday", "Friday", "Wednesday", "Monday"]$q$::jsonb, 1, $q$"...and the Hour will not be established except on a Friday."$q$, $q$Sahih Muslim$q$, 'seed'),
($q$friday$q$, $q$How many ayahs are in Surah Al-Kahf?$q$, $q$["128", "77", "110", "88"]$q$::jsonb, 2, $q$Al-Kahf has 110 ayahs.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$The last ayah of Al-Jumu'ah blames people who left the khutbah for what?$q$, $q$["Their children", "Rain", "Another prayer", "Trade or amusement"]$q$::jsonb, 3, $q$"When they saw trade or amusement, they rushed to it and left you standing."$q$, $q$Quran 62:11$q$, 'seed'),
($q$friday$q$, $q$Which surahs did the Prophet ﷺ often recite in Fajr on Friday?$q$, $q$["As-Sajdah and Al-Insan", "Ya-Sin and Ar-Rahman", "Al-Falaq and An-Nas", "Al-Kahf and Maryam"]$q$::jsonb, 0, $q$He recited Alif Lam Mim As-Sajdah and Al-Insan in Fajr on Fridays.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$Which pair of surahs did the Prophet ﷺ recite in the Jumu'ah prayer?$q$, $q$["Al-Mulk and Al-Qalam", "Al-Baqarah and Aal-Imran", "Al-Kahf and Maryam", "Al-Jumu'ah and Al-Munafiqun"]$q$::jsonb, 3, $q$He recited Al-Jumu'ah and Al-Munafiqun (and at times Al-A'la and Al-Ghashiyah).$q$, $q$Sahih Muslim$q$, 'seed'),
($q$friday$q$, $q$What should we do during the khutbah?$q$, $q$["Talk quietly", "Walk around", "Listen in silence", "Read on the phone"]$q$::jsonb, 2, $q$Listening attentively to the khutbah is required.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$If you tell someone "be quiet" during the khutbah, what has happened?$q$, $q$["You must repeat the prayer", "Nothing at all", "You earn extra reward", "You have spoken idly"]$q$::jsonb, 3, $q$"If you say to your companion 'Be quiet' while the imam is speaking, you have spoken idly."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$Going to Jumu'ah in the first hour is like offering what?$q$, $q$["An egg", "A hen", "A camel", "A cow"]$q$::jsonb, 2, $q$The first hour is like offering a camel, then a cow, a ram, a hen, then an egg.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$In Al-Kahf, what should the owner of the two gardens have said?$q$, $q$["Masha'Allah, la quwwata illa billah", "Astaghfirullah", "Allahu akbar", "Alhamdulillah"]$q$::jsonb, 0, $q$"Why did you not say when you entered your garden: Masha'Allah, la quwwata illa billah?"$q$, $q$Quran 18:39$q$, 'seed'),
($q$friday$q$, $q$Under the wall that Al-Khidr rebuilt there was the treasure of whom?$q$, $q$["Two orphan boys", "A king", "Musa", "The People of the Cave"]$q$::jsonb, 0, $q$Their father had been righteous, so Allah protected their treasure.$q$, $q$Quran 18:82$q$, 'seed'),
($q$friday$q$, $q$The last ayah of Al-Kahf tells the Prophet ﷺ to say he is what?$q$, $q$["A poet", "A king", "An angel", "Only a man like you, receiving revelation"]$q$::jsonb, 3, $q$"Say: I am only a man like you, to whom it has been revealed that your god is one God."$q$, $q$Quran 18:110$q$, 'seed'),
($q$friday$q$, $q$Which surah comes right after Al-Kahf?$q$, $q$["Ta-Ha", "Al-Isra", "Al-Anbiya", "Maryam"]$q$::jsonb, 3, $q$Al-Kahf is 18, then Maryam is 19.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$Which caliph added an extra adhan for Friday?$q$, $q$["Ali", "Uthman", "Umar", "Abu Bakr"]$q$::jsonb, 1, $q$As Madinah grew, Uthman added an earlier call so people could prepare.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$Which of these is sunnah on Friday?$q$, $q$["Staying away from the mosque", "Not speaking all day", "Wearing your best clothes and perfume", "Skipping breakfast"]$q$::jsonb, 2, $q$The Prophet ﷺ encouraged ghusl, perfume, good clothes and coming early.$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$What happens to the salawat we send on Friday?$q$, $q$["It is lost", "Nothing", "It counts only in Ramadan", "It is presented to the Prophet ﷺ"]$q$::jsonb, 3, $q$"...your salawat is presented to me."$q$, $q$Sunan Abu Dawud$q$, 'seed'),
($q$friday$q$, $q$What does "Jumu'ah" mean?$q$, $q$["Light", "Market", "Rest", "Gathering"]$q$::jsonb, 3, $q$Jumu'ah comes from the word for gathering: the Muslims gather for prayer.$q$, $q$$q$, 'seed'),
($q$friday$q$, $q$In Al-Kahf, why did the sleepers send one of them to town with silver coins?$q$, $q$["To call the king", "To find a ship", "To pay a tax", "To buy food"]$q$::jsonb, 3, $q$"Send one of you with this silver coin to the city and let him look for the purest food."$q$, $q$Quran 18:19$q$, 'seed'),
($q$friday$q$, $q$What was Al-Khidr's third act on the journey with Musa?$q$, $q$["Crossing the sea", "Rebuilding a falling wall", "Damaging a boat", "Feeding a town"]$q$::jsonb, 1, $q$First the boat, then the boy, then the wall.$q$, $q$Quran 18:77$q$, 'seed'),
($q$friday$q$, $q$Fasting on Friday alone (without a day before or after) is:$q$, $q$["Forbidden in Ramadan", "Obligatory", "Disliked", "The best fast"]$q$::jsonb, 2, $q$"None of you should fast on Friday unless he fasts a day before it or after it."$q$, $q$Sahih al-Bukhari$q$, 'seed'),
($q$friday$q$, $q$After the Jumu'ah prayer, what does the Quran tell us to do?$q$, $q$["Disperse and seek Allah's bounty", "Travel", "Fast the rest of the day", "Stay in the mosque until night"]$q$::jsonb, 0, $q$"When the prayer is finished, disperse in the land and seek the bounty of Allah."$q$, $q$Quran 62:10$q$, 'seed'),
($q$friday$q$, $q$Which prophet is mentioned by name in Surah Al-Kahf?$q$, $q$["'Isa", "Ibrahim", "Nuh", "Musa"]$q$::jsonb, 3, $q$Musa is named in his journey with Al-Khidr.$q$, $q$Quran 18:60$q$, 'seed'),
($q$friday$q$, $q$What light is promised to the one who reads Al-Kahf on Friday?$q$, $q$["A light between the two Fridays", "A light on Eid", "A light in Ramadan only", "A light only in the grave"]$q$::jsonb, 0, $q$The narration promises a light between that Friday and the next.$q$, $q$Al-Hakim / Al-Bayhaqi$q$, 'seed')
on conflict do nothing;
