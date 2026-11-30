# Postmortem: на staging не працював вхід, а алерт помилково назвав зламаним прод

**Blameless (без пошуку винних)** — шукаємо, *що в системі* дозволило помилці статися і дійти до людей, а не
*хто* винен. Людина помиляється завжди; добра система ловить помилку раніше за користувача. Тому в тексті немає
«X забув» — є «зміна пройшла без перевірки, яка б це помітила».

| | |
|---|---|
| Дата інциденту | 2026-11-30 |
| Автори | черговий розробник (у навчальній команді він же PM) |
| Статус | закрито |
| Серйозність | **SEV3** — за матрицею PM ([docs/operations.md, розділ 2](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling-spec/blob/main/docs/operations.md)): «зламано лише staging» і «хибний алерт „прод червоний“, коли зламано лише staging» — обидва приклади SEV3 |
| Середовище | staging (дріл; прод і база проду не постраждали) |
| Стенограма розбору агентом | [2026-11-30-staging-publishable-key-rca.md](2026-11-30-staging-publishable-key-rca.md) |
| Issue інциденту | [#77](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/issues/77) |

## Підсумок

Навчальний дріл: для гілки `staging` у Vercel задали хибне значення `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` і зробили
Redeploy. Staging 12 хвилин відкривав сторінку входу, але не пускав усередину: база не приймала ключ. Smoke помітив це
за 16 секунд після деплою, і алерт прийшов у Telegram. Дріл знайшов і справжню ваду, якої ми не планували: через
2 хвилини прийшов **другий, хибний алерт — про прод**, хоча прод працював. Обидві причини знайшов агент у профілі
«лише пропонує»; виправили людина (змінна, новий деплой staging) і PR #81 (умова smoke для проду + тест).

## Вплив (мовою користувача)

- **Staging, 19:37–19:49 UTC (12 хв):** сторінка входу відкривалась, але увійти й побачити розклад було неможливо.
  Staging у цей час ніхто не використовував (PM не проводив приймання); дані не змінювались і не втрачені.
- **Прод:** не постраждав. Працівники практики нічого не помітили: прод весь час відповідав, база проду в порядку.
- **Черговий:** отримав хибний алерт «ЧЕРВОНИЙ SMOKE … production». Якби це сталося вночі, людину розбудили б
  через прод, який працює. Часті хибні алерти привчають їх ігнорувати, і тоді пропускають справжній.

## Хронологія

Час — UTC (Київ = UTC+2). Кожен рядок — з джерелом доказу.

| Час | Подія | Доказ |
|---|---|---|
| ≈19:21 | Зміна, яка зламала: перевизначення `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` лише для Preview → гілка `staging`, явно фальшиве значення (не справжній ключ), нотатка «Drill #77: delete after the drill» | Vercel → Environment Variables («Added 27m ago» о 19:48); [коментар у #77](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/issues/77#issuecomment-7289705035) |
| 19:36:57 | Redeploy `staging` (коміт `181f5d6`) запущено | статус Vercel `pending`, деплой `dpl_7oHHkqjv1DrzbbkZE69AjPREPq3P` |
| **19:37:15** | Деплой staging Ready (**T0**) | статус Vercel `success` на `181f5d6` |
| 19:37:16 | Статус Vercel на `181f5d6` запускає job `prod` smoke (про це — розділ «Першопричина», друга вада) | [прогін 46497226019](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/actions/runs/46497226019), подія `status` |
| 19:37:30 | **Сигнал:** job `deploy` червоний: `/api/health` 503, `reason: invalid-api-key` | [прогін 46497239057](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/actions/runs/46497239057) |
| **19:37:31** | **Алерт 1** у Telegram: «ЧЕРВОНИЙ SMOKE … job: deploy» (**T1**) | крок «Алерт людині в Telegram» того самого прогону |
| 19:39:08 | **Алерт 2 (хибний):** «ЧЕРВОНИЙ SMOKE … job: prod, Середовище: production, Коміт: 181f5d6» | прогін 46497226019; знімок Telegram (21:39 за Києвом), без chat id |
| ≈19:39 | Алерти прочитала людина | знімок Telegram |
| 19:43–19:47 | Розбір агентом у профілі «лише пропонує» | [стенограма](2026-11-30-staging-publishable-key-rca.md) |
| 19:46:41 | Виправлення другої вади злито: [PR #81](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/pull/81) (`6a39758`) | PR #81 |
| 19:47:22 | Smoke проду на `6a39758` зелений | [прогін 46499008969](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/actions/runs/46499008969) |
| ≈19:48 | Перевизначення ключа для `staging` видалено у Vercel | Vercel: «Removed Environment Variable successfully» |
| 19:49:03 | Гілка `staging` — fast-forward до `main` (`6a39758`), Vercel збирає новий деплой | `git push`, runbook розділ 6 |
| **19:49:38** | Smoke staging зелений: `appEnv: staging`, `supabaseRef: fawhzyiplnqbqpdegbbu`, `db: ok` — інцидент закрито (**T2**) | [прогін 46499426254](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/actions/runs/46499426254) |

## Виявлення

- **Сигнал:** червоний smoke job `deploy` (`repository_dispatch` від Vercel) → «ЧЕРВОНИЙ SMOKE» у Telegram.
  Трекер помилок (`onRequestError`) мовчав, як і очікували: `/api/health` повертає 503, а не кидає виняток.
- **Час до виявлення:** від готовності поломаного деплою (19:37:15) до алерту (19:37:31) = **16 с**.
- **Час до відновлення:** від алерту (19:37:31) до зеленого smoke (19:49:38) = **12 хв 7 с**.
- Що помітили б без сигналу: нічого до першої спроби входу на staging — тобто до приймання PM, можливо, через дні.

## Першопричина

Кожне твердження — з доказом, який можна відкрити з репо чи прогону.

**Вада 1 — поломка staging (запланована дрілом).**

| Твердження | Доказ |
|---|---|
| На staging змінна `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` мала хибне значення | відповідь `/api/health` у прогоні 46497239057: `{"status":503,"ok":false,"sha":"181f5d6…","env":"preview","appEnv":"staging","supabaseRef":"fawhzyiplnqbqpdegbbu","db":"down","reason":"invalid-api-key"}` |
| `invalid-api-key` означає саме відмову Supabase через ключ, а не паузу чи 5xx | `classifyDbProbe` у `src/lib/health.ts` (стенограма: агент прочитав функцію) |
| Код ні до чого: той самий коміт `181f5d6` на staging був зелений о 18:58:19 | [прогін 46490087129](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/actions/runs/46490087129) |
| `NEXT_PUBLIC_*` вбудовуються під час збірки, тож зміна змінної діє лише після Redeploy — тому поломка проявилась о 19:37, а не о 19:21 | Next.js: публічні змінні вбудовуються в build; runbook розділ 4 |

**Тригер:** Redeploy гілки `staging` після зміни змінної.

**Вада 2 — хибний алерт про прод (знайдена дрілом, не планувалась).**

| Твердження | Доказ |
|---|---|
| Статус Vercel `success` від деплою staging на коміті `181f5d6` запустив job `prod` | прогін 46497226019: подія `status`, `EXPECT_SHA: 181f5d6…`, `headSha` (GITHUB_SHA) = `cd02163` |
| Умова job `prod` пропускала будь-який коміт, що *міститься* в `main`, а не лише HEAD | `.github/workflows/smoke.yml` до `6a39758`: `contains(github.event.branches.*.name, github.event.repository.default_branch)`; `git merge-base --is-ancestor 181f5d6 origin/main` → так |
| Тож job `prod` чекав на проді старий коміт, якого там не могло бути | `##[error]https://therapy-scheduling-two.vercel.app показує cd02163, а очікувався 181f5d6 — деплой main не пройшов чи зроблено Instant Rollback?` |

**Тригер:** будь-який деплой коміту, старішого за HEAD `main` (гілка `staging` до fast-forward, Redeploy старого
preview). Smoke v2 з'явився сьогодні (PR #69), і дріл став першим таким деплоєм.

## Що НЕ було причиною

| Гіпотеза | Як перевірили | Чому відкинули |
|---|---|---|
| Поганий коміт у коді | той самий `181f5d6` на staging був зелений о 18:58:19 (прогін 46490087129); між `181f5d6` і `cd02163` змінено лише `.github/dependabot.yml` | змінилась лише змінна збірки |
| База staging на паузі чи недоступна | `reason` був би `paused` чи `status-5xx`; о 19:42:55 інший preview до тієї самої бази `fawhzyiplnqbqpdegbbu` отримав `db: ok` (прогін 46498231684) | база відповідала; не приймала лише ключ |
| Staging ходить у базу проду | у червоній відповіді `supabaseRef: fawhzyiplnqbqpdegbbu` (staging), не `jgrorsssbxzetijigwtx` | адреса бази правильна |
| Захист Vercel чи секрет обходу | у тій самій відповіді smoke `root: 200`, `login: 200`, `bypass: true` | обхід працював |
| Прод зламано / Instant Rollback (алерт 2) | прод о 19:39:08 — `health 200`, `db: ok`, показує *новіший* `cd02163` = HEAD `main`; шість спроб за 105 с — щоразу `cd02163` | прод справний; хибне очікування smoke |
| Інцидент провайдера | статус-сторінки не перевіряли («невідомо» у розборі); інший preview до тієї самої бази в той самий час працював | збій лише в нашій конфігурації |

## Усунення

- **Зупинили шкоду:** видалили лише перевизначення ключа для гілки `staging` → staging бере загальний Preview-ключ
  (той самий проєкт Supabase staging) → новий деплой `staging` (fast-forward з `main`; Redeploy в інтерфейсі Vercel
  просить код з пошти, git-шлях — ні).
- **Виправили причину хибного алерту:** [PR #81](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/pull/81) —
  job `prod` на подію `status` лише для HEAD `main` (`github.event.sha == github.sha`).

## Що спрацювало, що ні, де пощастило

- **Спрацювало:** алерт дійшов за 16 с; `/api/health` назвав причину (`invalid-api-key`) і базу (`supabaseRef`), тож
  гіпотезу «не та база» відкинули одразу; агент у профілі «лише пропонує» за 4 хв знайшов обидві причини, спроба
  запису отримала відмову; прод не зачепило.
- **Не спрацювало:**
  - smoke проду реагував на деплої старих комітів і дав хибний алерт про прод;
  - MCP Vercel і Supabase в неінтерактивній сесії агента були `needs-auth`, тож журнали Vercel агент не бачив і не
    підтвердив, *коли* і *як* змінилась змінна — це видно лише в інтерфейсі Vercel;
  - Redeploy в інтерфейсі Vercel просить код з пошти — черговий без доступу до пошти не відновить staging цим шляхом.
- **Пощастило:** це був staging у дріл, а не прод; змінну змінили свідомо й з нотаткою, тож людина одразу знала, що
  видаляти.

## Дії

| Дія | Власник | Перевірка, якою вона стала | Посилання |
|---|---|---|---|
| Job `prod` smoke запускати на подію `status` лише для HEAD `main` | розробник | **CI:** `tests/smoke-workflow.test.ts` (job `app`, `npm test`) падає, якщо з умови зникне `github.event.sha == github.sha`; на старій умові — 2 з 3 тестів червоні | [PR #81](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/pull/81) — **зроблено** |
| Runbook: рядок «очікувався старіший коміт, ніж на проді» — хибна тривога, не відкат; відновлення staging без коду з пошти (fast-forward); розбір агентом — інтерактивно, щоб MCP мав вхід | розробник | перевіряє наступний дріл за runbook | `docs/runbook.md` (PR #78) — **зроблено** |
| Розглянути перевірку ключа Supabase під час збірки (один запит; не прийнято — збірка падає, а аліас лишається на робочому деплої) або щоденний smoke аліасу staging | розробник | нова перевірка в CI чи `smoke.yml` (окремий PR, після ADR, бо змінює збірку) | заплановано, до релізу `v1.0.0` не блокує |

## Додатки

Рядок помилки червоного smoke staging (прогін 46497239057):

```text
::error::"/api/health": ключ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY у Vercel не приймається — звірте змінні цього середовища і зробіть Redeploy
```

Зелений smoke staging після виправлення (прогін 46499426254, 19:49:38):

```json
{"base":"https://therapy-scheduling-kmvly1s99-hryhorii-haponiuk-s-projects.vercel.app","target":"deploy","bypass":true,"root":200,"login":200,"health":{"status":200,"ok":true,"sha":"6a397585af3bdb432034e3f6be535b71c57accbc","env":"preview","appEnv":"staging","supabaseRef":"fawhzyiplnqbqpdegbbu","db":"ok","reason":""}}
```

Smoke проду на тому самому коміті (прогін 46499423193, подія `status` на HEAD `main` — job `prod` запустився й зелений):

```json
{"base":"https://therapy-scheduling-two.vercel.app","target":"prod","bypass":true,"root":200,"login":200,"health":{"status":200,"ok":true,"sha":"6a397585af3bdb432034e3f6be535b71c57accbc","env":"production","appEnv":null,"supabaseRef":"jgrorsssbxzetijigwtx","db":"ok","reason":""}}
```

Текст алерту 2 і причина — у [коментарі issue #77](https://github.com/HryhoriiHaponiukQuitCode/therapy-scheduling/issues/77#issuecomment-7289774680); знімок Telegram (без chat id) — у чергового, у репо не кладемо.
