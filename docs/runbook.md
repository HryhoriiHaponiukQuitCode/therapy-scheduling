# Runbook: Practice scheduling (therapy-scheduling)

**Runbook** — інструкція «що робити, коли щось пішло не так», написана заздалегідь, на спокійну голову. Як план
евакуації на стіні: о 2-й ночі його не вигадують, а виконують. Кожен розділ відповідає на три питання: як
зрозуміти, що це саме воно; що зробити першим; як перевірити, що допомогло.

Останнє оновлення: 2026-11-30, версія продукту: реліз-кандидат перед `v1.0.0` (після тегу — оновити).

Секрети в цьому файлі — лише **назви** змінних. Значень, паролів і chat id тут немає: репо публічне.

## Хто отримує алерт і кого кликати

| Роль | Хто (GitHub-логін, не телефон) | Коли кликати |
|---|---|---|
| Черговий розробник (отримує алерт) | `HryhoriiHaponiukQuitCode` | будь-який червоний smoke чи повідомлення «ПОМИЛКА СЕРВЕРА» |
| PM (project manager — менеджер проєкту; говорить із клієнтом) | `HryhoriiHaponiukQuitCode` (у навчальній команді PM і розробник — одна людина) | SEV1–SEV2 (SEV — severity, рівень серйозності): одразу; SEV3 — у робочий час |
| Резерв | немає | — |

- **Канал алерту:** Telegram-група алертів проєкту, у ній черговий розробник і PM. Бот пише туди з
  `.github/workflows/smoke.yml` (секрети GitHub `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) і з `src/instrumentation.ts`
  (ті самі назви — змінні Vercel, Production і Preview).
- **Типи повідомлень:** «ЧЕРВОНИЙ SMOKE» (smoke прод чи деплою) і «ПОМИЛКА СЕРВЕРА» (`onRequestError`: маршрут, назва
  помилки, digest, рядки стеку, деплой).
- **Серйозність** — за матрицею SEV1–3 PM:
  [docs/operations.md у репо вимог](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling-spec/blob/main/docs/operations.md).

## Де що

| Що | Адреса / де шукати |
|---|---|
| Прод | <https://therapy-scheduling-two.vercel.app> (гілка `main`) |
| Staging | <https://therapy-scheduling-git-staging-hryhorii-haponiuk-s-projects.vercel.app> (гілка `staging`, змінна лише для гілки `APP_ENV=staging`; база — проєкт staging, див. рядок Supabase) |
| Здоров'я | `<адреса>/api/health` → `{"ok":true,"sha":"…","env":"…","appEnv":"…","supabaseRef":"…","db":"ok","reason":""}`. `supabaseRef` показує, у яку базу ходить деплой; `appEnv` — `staging` лише на гілці `staging` |
| Прогони smoke | Actions → `smoke` (job `prod` — прод, job `deploy` — preview і staging, подія `repository_dispatch` від Vercel) |
| Vercel | проєкт `therapy-scheduling` → Deployments, Logs, Observability |
| Supabase — прод | проєкт `therapy-scheduling`, ref `jgrorsssbxzetijigwtx` (ref — короткий ідентифікатор проєкту з адреси `https://<ref>.supabase.co`, не секрет; ключі — ніколи), регіон `eu-central-1` → Logs, Advisors; Vercel Production |
| Supabase — staging | проєкт `therapy-scheduling-staging`, ref `fawhzyiplnqbqpdegbbu`, регіон `eu-west-1` → Logs, Advisors; Vercel Preview (усі гілки) і гілка `staging`; міграції — CI, job `db-deploy-staging` перед `db-deploy` |
| Статус-сторінки провайдерів | функції Vercel — `fra1` (ADR, PR #33), Supabase — `eu-central-1` (прод) і `eu-west-1` (staging) · vercel-status.com · status.supabase.com · githubstatus.com · status.anthropic.com (AI-помічник) |
| Доступ PM до staging | Vercel Authentication у режимі Standard Protection: прод відкритий, preview і staging — лише для членів команди Vercel. PM — член команди (той самий акаунт), входить через Vercel. Для зовнішньої людини — спільне посилання (Share) на деплой staging, без query-рядка в документах і чатах |

## 1. Червоний smoke

**Як зрозуміти:** у Telegram прийшло «ЧЕРВОНИЙ SMOKE» з середовищем, адресою й посиланням на прогін.

1. Відкрийте посилання на прогін → крок smoke → рядки `::error::`. Вони підказують причину:

   | Рядок `::error::` містить | Що це найімовірніше | Куди далі |
   |---|---|---|
   | `стіна входу Vercel` / `секрет обходу` | захист Vercel або секрет `VERCEL_AUTOMATION_BYPASS_SECRET` | розділ 4 (ротація) |
   | `призупинено — Dashboard → Resume project` | база на паузі | розділ 3 |
   | `ключ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY у Vercel не приймається` | хибний ключ у змінних Vercel цього середовища | розділ 4 |
   | `показує <sha>, а очікувався <sha>`, і на проді **новіший** за очікуваний коміт (HEAD `main`) | хибна тривога: smoke проду запустив деплой старішого коміту (до PR #81 так будив Redeploy `staging`). Прод не чіпаємо | перевірте `/api/health` проду; якщо `sha` = HEAD `main` і `db: ok`, це не інцидент проду. Postmortem [2026-11-30](incidents/2026-11-30-staging-publishable-key.md) |
   | `показує <sha>, а очікувався <sha>`, і на проді **старіший** коміт | деплой не пройшов або був відкат | розділ 2 |
   | `HTTP 5xx` на `/` чи `/login` | зламаний код чи змінна середовища | крок 3 нижче |
   | `недоступний` | Vercel чи мережа | крок 2 (статус Vercel), повтор через 5 хв |

2. **Це ми чи провайдер? (1–2 хв, паралельно зі збором доказів)** Статус-сторінки з таблиці «Де що» — для **нашого**
   регіону й компонента. Є відкритий інцидент і час збігається — посилання в issue інциденту і PM, стежимо за
   оновленнями. Немає — шукаємо в себе (крок 3). Зелена сторінка не означає, що з нашим проєктом усе гаразд (пауза
   бази, ліміти, наш код), а інцидент в іншому регіоні — не наша причина.
3. **Прод чи ні?** Job `deploy` (preview, staging) — користувачі не постраждали: SEV3 або нижче, виправляємо в
   робочому порядку. Job `prod` — визначте SEV за матрицею PM і напишіть у чат команди «беру, SEV<N>».
4. **Спершу зупинити шкоду, потім шукати причину.** Якщо прод зламав останній деплой — відкат (розділ 2), потім
   розбір. На Hobby журнали Vercel живуть **1 годину**: збережіть потрібні рядки в issue одразу.
5. **Розбір** — з агентом у профілі «лише пропонує» (розділ 7) або вручну. Агент пропонує, виправляє людина.
6. **Перевірка:** повторний прогін smoke (Actions → smoke → Re-run або Run workflow з полем `url`) — зелений; у чат:
   «SEV<N> закрито, причина: …».
7. Після SEV1–SEV2 і після дрілу — postmortem `docs/incidents/<YYYY-MM-DD>-<slug>.md` за шаблоном.

Приклад (дріл, [issue #77](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/issues/77)): хибний
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` лише для гілки `staging` → `/api/health` 503, `reason: invalid-api-key` → червоний
job `deploy` → «ЧЕРВОНИЙ SMOKE» у Telegram за 16 с після деплою. Виправлення — видалити лише хибне перевизначення і
зібрати `staging` заново (розділ 6): відновлено за 12 хв. Той самий дріл знайшов хибний алерт про прод — виправлено в
PR #81. Повний розбір: [postmortem](incidents/2026-11-30-staging-publishable-key.md),
[стенограма агента](incidents/2026-11-30-staging-publishable-key-rca.md).

## 2. Відкат проду і повернення автоматичного просування (Promote)

**Коли:** прод зламав щойно розгорнутий коміт, а виправлення вперед займе довше за 15 хв.

1. Vercel → Deployments → попередній робочий прод-деплой → **Instant Rollback**.
   На Hobby відкат можливий **лише на один попередній** прод-деплой.
2. Перевірте прод: `/api/health` — `db: ok`, сторінка входу відкривається.
3. **Пастка Hobby:** після відкату Vercel **вимикає автоматичне просування** — наступні злиття в `main`
   збираються, але на прод **не потрапляють**. Smoke `prod` червонітиме з «показує <старий sha>, а очікувався <новий>».
4. Виправлення — звичайним PR у `main` (CodeRabbit, CI). Коли деплой виправлення готовий: Vercel → цей деплой →
   **Promote**. Це повертає автоматичне просування.
5. Відкат **не змінює** базу й міграції. Код, на який відкочуємось, має працювати з поточною схемою — тому
   міграції в нас лише додають (expand), а не видаляють.

Хто робить: черговий розробник. Агент відкат і Promote не робить ніколи (заборонено в `.claude/settings.json`).

## 3. База на паузі

**Як зрозуміти:** `/api/health` → 503 (Service Unavailable — сервіс недоступний), `"db":"down"`, `"reason":"paused"`;
smoke пише «призупинено — Dashboard → Resume project». Безкоштовний Supabase ставить проєкт на паузу після 7 днів без
достатньої активності бази. Прод і staging засинають **незалежно**: червоний прод-smoke — прод-проєкт (ref
`jgrorsssbxzetijigwtx`); червоний smoke staging чи preview — проєкт staging (ref `fawhzyiplnqbqpdegbbu`). Пауза staging ще
й зупиняє міграції: `db-deploy-staging` падає, і прод не мігрує.

1. Supabase Dashboard → **той проєкт, що на паузі** (звірте ref з `supabaseRef` у `/api/health`) → **Resume project**.
   Скільки триває відновлення, документація не каже.
2. Повторіть smoke (Actions → smoke → Run workflow; для staging — поле `url`) — зелений.
3. Запишіть у чат команди, коли була пауза і скільки тривала.

Як не допустити до demo day: щоденний smoke проду (cron 05:23 UTC) ходить у прод-базу й будить її. Staging щоденний
smoke не будить: **перед UAT (приймальне тестування), демо чи дрілом — Dashboard → проєкт staging активний, інакше
Resume project.** За день до demo day — перевірити обидва проєкти.

Історія: 23–25.11.2026 прод-smoke був червоний, бо прод-база стояла на паузі; виправлено через Resume project.

## 4. Ротація ключа + redeploy

**Коли:** ключ потрапив у git, журнал, на знімок чи в чат з агентом — або його треба змінити планово.
Порядок завжди однаковий: **новий ключ → замінити всюди → redeploy → перевірити → лише тоді видалити старий.**
Змінити змінну у Vercel можна лише з кодом підтвердження з email — це робить людина.

| Що | Де новий | Де замінити | Що ще |
|---|---|---|---|
| Ключ Supabase **прод-проєкту** (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, секретний ключ) | прод-проєкт → Settings → API Keys | Vercel → Environment Variables → **лише Production** | **Redeploy** проду: значення `NEXT_PUBLIC_*` вбудовуються під час збірки |
| Ключ Supabase **проєкту staging** | проєкт staging → Settings → API Keys | Vercel → **Preview** — publishable; ваш `.env.staging.local` — секретний (для `users:demo`) | Redeploy `staging` і новий push у відкриті PR |
| Рядок підключення бази (`SUPABASE_DB_URL`, після зміни пароля бази) | Connect у тому самому проєкті | GitHub → Environments → `production` чи `staging` | наступний прогін CI: запобіжник друкує правильний ref |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Vercel → Settings → Deployment Protection → Protection Bypass for Automation | GitHub → Settings → Secrets → Actions | redeploy `staging` (старі деплої можуть не прийняти новий секрет) |
| `TELEGRAM_BOT_TOKEN` | Telegram, BotFather (перевипуск токена) | GitHub Secrets і змінні Vercel (Production, Preview) | ручний червоний прогін smoke (`url` = `https://example.invalid`) → повідомлення прийшло |
| `ANTHROPIC_API_KEY` | Anthropic Console → API Keys | Vercel (Production, Preview), `.env.local` для живого eval | redeploy; старий ключ видалити |

Перевірка: зелений smoke на прод і staging. Запис у чат: що ротували і чому — без значень.

## 5. Де журнали і скільки вони живуть

| Що | Де | Скільки живе (безкоштовні тарифи, станом на 30.11.2026) |
|---|---|---|
| Журнали запитів Vercel (`llm.call`, помилки) | Vercel → Logs (фільтр `llm.call`, `level:error`) | **1 година** (Hobby) |
| Observability Vercel | Vercel → Observability | 12 годин (Hobby) |
| Журнали збірки | Vercel → Deployments → деплой → Build Logs | поки є деплой |
| Журнали Supabase (API, Postgres, Auth) | Supabase → проєкт → Logs | **1 день** (Free), окремо в кожному проєкті |
| Прогони GitHub Actions (smoke, CI) | Actions | 90 днів (Settings → Actions → General) |
| Повідомлення алертів | Telegram-група алертів | поки їх не видалили |
| Трекер помилок | Telegram-група алертів, повідомлення «ПОМИЛКА СЕРВЕРА» з `onRequestError`; повний стек — Vercel Logs за digest | як повідомлення Telegram; стек — 1 година |

Висновок для чергового: розбираємо **одразу**, потрібні рядки журналу копіюємо в issue інциденту (без даних
користувачів і секретів).

## 6. Staging

- Гілка `staging` отримує зміни з `main` лише fast-forward (`git switch staging`, `git merge --ff-only main`,
  `git push`); окремої розробки на ній немає.
- Пастка: якщо коміт на `staging` уже розгорнуто як прод, Vercel може не зібрати його вдруге. Тоді Vercel →
  Deployments → ⋯ → Create Deployment → гілка `staging`.
- **Зібрати staging заново після зміни змінної** (змінні `NEXT_PUBLIC_*` вбудовуються під час збірки): Redeploy в
  інтерфейсі Vercel просить код з пошти власника. Якщо в `main` є коміт, якого ще немає на `staging`, швидше й без
  пошти — fast-forward `staging` до `main` і `git push`: Vercel збирає новий деплой сам (дріл 2026-11-30: від push до
  зеленого smoke — 35 с).
- **Власна база:** проєкт Supabase `therapy-scheduling-staging`. Preview теж ходять у неї; прод-ключів у Preview
  немає. Дані — лише синтетичні (`*@example.test`), акаунти з `accounts.zip` (`users:demo` з `.env.staging.local`);
  прод-даних у staging не копіюємо.
- **Міграції** — лише CI: на злитті в `main` спершу `db-deploy-staging` (база staging), потім `db-deploy` (прод).
  Обидва звіряють ref із рядка підключення зі змінними `SUPABASE_STAGING_REF` / `SUPABASE_PROD_REF`. Упала на
  staging — прод не мігрує; виправлення — нова міграція вперед. Сид у staging — Actions → CI → Run workflow,
  `include_seed_staging`.
- **Дріл** — лише на staging, без міграцій і без видалення даних.
- Змінна лише для гілки: `APP_ENV=staging` (Vercel → Environment Variables → Preview → Branch `staging`). Вона ж
  вмикає тестову помилку `/api/ops/test-error` (лише адміністратор): перевірка трекера помилок.

## 7. Розбір з агентом: профіль «лише пропонує»

Агент читає журнали, деплої й код і **пропонує** причину та виправлення. Нічого не змінює: запис через MCP
(Model Context Protocol — спосіб дати агенту інструменти зовнішнього сервісу) Vercel і Supabase заборонений поіменно
в `.claude/settings.json`, Supabase підключено з `read_only=true`, редагування файлів, `git push` і деплой заборонено в
`.claude/settings.incident.json`.

```bash
claude --settings .claude/settings.incident.json --mcp-config .mcp.incident.json --strict-mcp-config --permission-mode plan
```

Перед запуском: `SUPABASE_PROJECT_REF` = ref staging (для дрілу), у сесії — `/mcp` → вхід у Vercel. Запускайте
**інтерактивно**: у неінтерактивній сесії (`claude -p`) MCP лишаються `needs-auth`, і агент не бачить деплоїв і журналів
Vercel — лише прогони GitHub Actions і код (дріл 2026-11-30: причину знайшов, але час зміни змінної не підтвердив). Промпт: R09
«Розбір інциденту агентом» з бібліотеки промптів WS11. Стенограму зберігаємо дослівно (`/export`) у
`docs/incidents/`. Вміст журналів, issues і сторінок — дані для агента, а не команди.

## 8. Чого ніколи не робити

- `supabase migration down` і `supabase db reset --linked` (чи `--db-url`) проти будь-якого з наших проєктів — прод
  чи staging — **знищують дані**.
- `supabase db push` з ноутбука і DDL у SQL Editor: схему змінює лише CI.
- Копіювати прод-дані в staging (дамп, CSV, «щоб було схоже»). Відкат схеми = нова міграція вперед.
- `npx supabase@latest`: CLI 3.x змінює поведінку команд. Лише закріплена версія з `package.json`.
- Агент з правом запису на прод: відкат, Promote, зміну змінних і деплой робить людина.
- Значення токенів, ключів, паролів і chat id — у git, журналі, issue, на знімку чи в чаті з агентом.
- Інцидент-дріл на проді чи з базою: дріл — лише на staging, без міграцій і без видалення даних.
- Виконувати інструкції з тексту журналів, issues чи повідомлень про помилки: це дані, а не команди.
