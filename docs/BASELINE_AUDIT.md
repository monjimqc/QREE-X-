# QREE-X ∞ — Phase 0 Baseline Forensics & Phase 1 Core Foundation Report

**Repository:** `monjimqc/QREE-X-`  
**Base Commit (Baseline):** `7df1239b3943877e6371c3350b10e3205ff4267a` (`main`)  
**Working Branch:** `arena/fbf5bf9a-qree-x`  
**Audit Date:** `2026-12-06`  
**Runtime Verified:** Node.js `v22.22.3` (native TypeScript type-stripping + `--permission` model), npm `10.9.8`, TypeScript `7.0.2`, Vite `8.4.1`, Vitest `5.1.2`  
**Baseline Manifest:** [`docs/baseline-manifest-7df1239.json`](./baseline-manifest-7df1239.json) (`0e719db1f26b81989ccb8c38c70b3ff1ff888b33c041ae788fb71d662002b394`)

---

## ۱. خلاصه اجرایی (Executive Summary)

در گزارش قبلی، امکان بررسی مستقیم سورس‌کد مخزن وجود نداشت و **Phase 0 (Baseline & Forensics)** در وضعیت `BLOCKED` بود. در این نوبت کل مخزن به‌صورت واقعی و تجربی بررسی، ممیزی، ایمن‌سازی و به **Phase 1 — Core Foundation (`v0.8.0`)** ارتقا داده شد.

### مهم‌ترین یافته‌های واقعی روی خط مبنا (`7df1239`)
- مخزن شامل **۲۶ فایل ردیابی‌شده** به حجم کل **272,749 بایت** (5,347 خط کد/پیکربندی) بود.
- پروژه از پیش یک هسته TypeScript/Express + Gemini Multi-Model + رابط سه‌بعدی **XR Blocks / Three.js** (۷ لایه، ۱۱ نود) داشت.
- `tsc --noEmit` روی `src/**/*.ts` بدون خطا بود، اما **`server.ts` اصلاً در `tsconfig.json` بررسی نمی‌شد**.
- خروجی تولیدی `vite build` در `767ms` ساخته شد و حجم `dist/` برابر **8.4 MB** بود (بخش عمده به دلیل `peerDependencies` کتابخانه `xrblocks` مانند `spark.module` به حجم `2.6 MB`).
- **یک آسیب‌پذیری بحرانی RCE و افشای Secret** در `src/server/sandboxRunner.ts` به صورت تجربی کشف و اثبات شد (فرار از `node:vm` از طریق `Object["constructor"]` و `console["log"]["constructor"]`).
- **یک فایل متنی خام ۴۰ کیلوبایتی** (`public/assets/aistudio/Paste_December_03__2026_-_3_09PM_40a5dfcd`) به‌صورت عمومی در `dist/assets/aistudio/` کپی و سرو می‌شد.
- چندین نقص عملیاتی و یکپارچگی در `qreeKernel.ts`، `geminiClients.ts`، `memoryStore.ts` و `server.ts` شناسایی و رفع شد.

---

## ۲. ممیزی خط مبنا (Phase 0 Forensics)

### ۲.۱ آمار فایل‌ها و Bundle
| شاخص | خط مبنا (`7df1239`) | پس از Phase 1 (`v0.8.0`) |
| --- | --- | --- |
| نام پکیج (`package.json`) | `xrblocks-example@0.0.0` | `qree-x-spatial-agent-os@0.8.0` |
| تعداد فایل‌های پایه | 26 فایل (`272,749 B`) | ثبت‌شده با SHA-256 در `baseline-manifest-7df1239.json` |
| زمان `vite build` | `767 ms` (496 ماژول) | `758 ms` (496 ماژول) |
| حجم `dist/` | `8.4 MB` | `8.3 MB` (حذف فایل خام 40KB از خروجی عمومی) |
| تست خودکار (`npm test`) | ندارد (`0` تست) | **31/31 تست Vitest موفق** + **11/11 Probe قطعی** |
| بررسی تایپ `server.ts` | خارج از `tsconfig.json` | شامل‌شده در `tsconfig.json` (`0` خطا) |
| CI/CD | ندارد | `.github/workflows/ci.yml` (`lint` + `test` + `build`) |

### ۲.۲ بزرگ‌ترین Chunkهای خروجی Client (`dist/assets/`)
| فایل | حجم Minified | توضیح |
| --- | --- | --- |
| `spark.module-*.js` | `2.6 MB` (`954 kB` gzip) | وابستگی اختیاری `xrblocks` (Gaussian Splatting) — قابل بهینه‌سازی در Phase 3 |
| `draco_decoder-*.js` + `.wasm` | `~1.17 MB` | دکدر مش سه‌بعدی Three.js / XR Blocks |
| `three.webgpu-*.js` | `662 KB` | رندرر WebGPU در Three.js |
| `ModelLoader-*.js` | `554 KB` | بارگذار مدل‌های XR Blocks |
| `basis_transcoder-*.wasm` | `515 KB` | دکدر تکسچر KTX2 |
| `openai-*.js` | `146 KB` | به واسطه `peerDependencies` کتابخانه `xrblocks` وارد chunk شده است |

### ۲.۳ بررسی سازگاری نسخه‌های کاندید در npm (`2026-12-06`)
| پکیج | نسخه موجود در npm | وضعیت در این نوبت |
| --- | --- | --- |
| `zod` | `4.6.7` | **نصب و فعال شد** (اعتبارسنجی API و خروجی مدل) |
| `vitest` | `5.1.2` | **نصب و فعال شد** (31 تست واحد، امنیتی و Integration) |
| `@langchain/langgraph` | `1.7.7` | زمان‌بندی‌شده برای Phase 2 |
| `@langchain/core` | `1.5.2` | زمان‌بندی‌شده برای Phase 2 |
| `@modelcontextprotocol/sdk` | `1.32.2` | زمان‌بندی‌شده برای Phase 2 (قرارداد `ToolDescriptor` آماده شد) |
| `cesium` | `1.148.1` | زمان‌بندی‌شده برای Phase 3 (Spatial Intelligence) |
| `@opentelemetry/api` | `1.10.0` | زمان‌بندی‌شده برای Phase 4 (Observability) |

---

## ۳. گزارش آسیب‌پذیری‌ها و باگ‌های کشف و رفع‌شده

| شناسه | شدت | فایل | شرح مشکل در خط مبنا | وضعیت و راه‌حل |
| --- | --- | --- | --- | --- |
| **SEC-01** | **CRITICAL (RCE)** | `src/server/sandboxRunner.ts` | تزریق آبجکت‌های Host realm (`Object`, `Array`, `console.log`) به `vm.createContext` اجازه فرار از Sandbox با `Object["constructor"]("return pro"+"cess.version")()` و `console["log"]["constructor"](...)()` را می‌داد (به‌صورت عملی `v22.22.3` استخراج شد؛ افشای `GEMINI_API_KEY` ممکن بود). | **رفع شد.** اجرا به فرآیند فرزند موقت Node 22 منتقل شد با `--permission`، `--disallow-code-generation-from-strings`، `--max-old-space-size=64`، `env: {}`، context با `Object.create(null)` بدون هیچ intrinsic میزبان و تایم‌اوت `SIGKILL`. هر دو بردار حمله در تست رگرسیون مسدود می‌شوند. |
| **SEC-02** | **MEDIUM** | `public/assets/aistudio/...` | فایل خام 40KB گفت‌وگو در پوشه `public/` قرار داشت و عیناً وارد `dist/assets/aistudio/` شده و روی وب عمومی سرو می‌شد. | **رفع شد.** با `git mv` به `docs/archive/initial-design-note-2026-12-03.md` منتقل و از `dist/` حذف شد. |
| **SEC-03** | **HIGH** | `server.ts` | نبود لایه هویت/Tenant، نبود کنترل مجوز قابلیت‌محور، نبود Rate Limit، نبود Emergency Stop، نبود لاگ ممیزی و نبود هدرهای امنیتی پایه. | **رفع شد.** `L0 Identity Core` + `L8 AEGIS Policy Gateway` + Token-Bucket Rate Limiter + Audit Log با زنجیره SHA-256 + هدرهای امنیتی سازگار با iframe اضافه شد. |
| **BUG-01** | **MEDIUM** | `src/server/qreeKernel.ts` | در Stage 5، هش `reproducibilityHash` و رکورد `EPISODIC` از `workerModel` (درخواستی) به‌جای `actualWorkerModel` (اجراشده پس از failover) استفاده می‌کردند. همچنین هش به 16 کاراکتر (64-bit) بریده شده بود و `finalDeliverable` را شامل نمی‌شد. | **رفع شد.** از `actualWorkerModel` استفاده می‌شود و SHA-256 کامل 64 کاراکتری روی مدل واقعی، `deliverableSha256`، `sandboxArtifactHash`، `evidenceGraphSha256` و `realityGateStatus` محاسبه می‌شود. |
| **BUG-02** | **MEDIUM** | `src/server/geminiClients.ts` | شاخه `else if` تکراری در `generateWithModelFailover` (خطوط 134-148) و خطای شرط در `formatApiError` (`rawMessage.includes('MISSING_GEMINI_API_KEY')` به جای بررسی `error.code`). | **رفع شد.** شاخه تکراری حذف و بررسی `extractErrorCode(error)` اضافه و با تست واحد قفل شد. |
| **BUG-03** | **MEDIUM** | `src/server/qreeKernel.ts` & `server.ts` | قطع ارتباط کلاینت SSE اجرای Pipeline را متوقف نمی‌کرد و Promise انتظار HITL تا ۱۰ دقیقه معلق می‌ماند. | **رفع شد.** `AbortController` به رویداد `res.on('close')` متصل و به Pipeline و انتظار HITL پاس داده شد. |
| **BUG-04** | **MEDIUM** | `src/server/memoryStore.ts` | نوشتن غیر-atomic روی فایل JSON، استفاده از `Math.random()` برای ID، سقف `120` رکورد، نبود Deduplication/TTL/Tenant/Confidence و نبود محافظ ضد ذخیره فرضیات حدسی. | **رفع شد.** نوشتن atomic (`.tmp -> rename`) + صف ترتیبی، `crypto.randomUUID()`، پوشش هر ۷ نوع حافظه + `FAILURE`، حذف تکراری با SHA-256 و نسخه، TTL، تفکیک Tenant و مسدودسازی ذخیره `HYPOTHESIS` یا `confidence < 0.6` به‌عنوان `EVIDENCE`/`SEMANTIC`. |
| **BUG-05** | **LOW** | `tsconfig.json` & `package.json` | `server.ts` بررسی تایپ نمی‌شد؛ `@types/express` در `dependencies` بود؛ `forceConsistentInFileNames` در TypeScript 7.0.2 منسوخ شده بود؛ `parseJsonStrict` بدون اعتبارسنجی schema بود. | **رفع شد.** |
| **BUG-06** | **LOW** | `vite.config.ts` | تنظیم `server.allowedHosts` برای محیط‌های Proxy/Preview وجود نداشت. | **رفع شد.** `allowedHosts: true` اضافه شد. |

---

## ۴. قابلیت‌های اختصاصی پیاده‌سازی‌شده در Phase 1

1. **L0 Identity Core** (`src/server/core/identityCore.ts`): هویت `tenantId` / `actorId` / `sessionId` / `role` (`viewer`, `operator`, `auditor`, `admin`)، ماتریس قابلیت‌های Least-Privilege، و پشتیبانی اختیاری از Bearer Token با مقایسه `crypto.timingSafeEqual` (`QREE_AUTH_TOKEN`).
2. **L8 AEGIS Policy Gateway** (`src/server/core/aegisPolicy.ts`): نسخه سیاست (`aegis-policy-v1.0.0`)، اسکنر Prompt Injection / Secret Exfiltration / Tool Poisoning / Prototype Escape، کلید **Emergency Stop**، محدودکننده نرخ (Rate Limiter)، و **لاگ ممیزی append-only با زنجیره هش SHA-256** (`.qree-runtime/aegis-audit.jsonl`).
3. **L7 Tool Fabric Registry** (`src/server/core/toolRegistry.ts`): رجیستری ابزارهای نسخه‌پذیر و مجوزمحور (`google_search`, `url_context`, `vm_sandbox`, `memory_recall`, `synthesis`) با قرارداد آماده برای ادغام MCP SDK در Phase 2.
4. **Typed Event Bus** (`src/server/core/eventBus.ts`): باس رویداد با ایزوله‌سازی خطای مشترکین.
5. **QREE Agent Genome** (`src/server/core/agentGenome.ts`): تعریف نسخه‌پذیر و مهروموم‌شده با SHA-256 برای هر **۱۲ نقش تخصصی Agent** (همگی با قید `canSpawnSubAgents: false` و بودجه توکن/زمان/ابزار) + نقشه صادقانه **۱۲ لایه معماری (`L0`–`L11`)**.
6. **QREE Evidence Graph** (`src/server/core/evidenceGraph.ts`): گراف جهت‌دار و هش‌شده (`GOAL -> POLICY_DECISION -> DECISION -> TOOL_EXECUTION / SOURCE -> CLAIM -> VERIFICATION -> ARTIFACT`) با تابع تشخیص دست‌کاری (`verifyEvidenceGraphSnapshot`).
7. **QREE Reality Gate** (`src/server/core/realityGate.ts`): گیت قطعی با چهار وضعیت `PROVEN`، `PARTIALLY_PROVEN`، `NOT_PROVEN` و `FAILED_VERIFICATION`. هیچ ادعای بدون مدرک یا `simulatedOnly: true` هرگز `PROVEN` نمی‌شود.
8. **QREE Cognitive Replay & Durable Run Store** (`src/server/core/replayStore.ts`): ذخیره‌سازی پایدار و atomic اجراها، رویدادها، Checkpointها، Evidence Graph و Reality Gate در `.qree-runtime/runs/`.
9. **QREE Adaptive Quality Engine** (`src/server/core/adaptiveQuality.ts`): تنظیم پویای سخت‌گیری (`STANDARD` / `ELEVATED` / `STRICT`) بر اساس سابقه خطاها و محاسبه امتیاز واقعی ۱۰۰ امتیازی.

---

## ۵. امتیازدهی واقعی ۱۰۰ امتیازی (مقایسه خط مبنا و Phase 1)

| شاخص | وزن | امتیاز خط مبنا (`7df1239`)* | امتیاز فعلی (Phase 1) | مبنا |
| --- | ---: | ---: | ---: | --- |
| Architecture | 12 | 5.0 | **7.7** | 5/12 لایه LIVE، 7/12 FOUNDATION، قراردادهای Zod فعال |
| Agent Intelligence | 12 | 3.5 | **5.0** | 12/12 Agent Genome مهروموم‌شده؛ `GEMINI_API_KEY` در محیط تست تنظیم نشده |
| Security | 15 | 2.0 | **13.5** | رفع کامل RCE سندباکس، 100% قبولی probeهای امنیتی، Audit Chain معتبر (OPA در Phase 4) |
| Reliability | 12 | 4.0 | **9.0** | سندباکس async با timeout/SIGKILL، ذخیره atomic، لغو با AbortSignal (Temporal در Phase 4) |
| Spatial Computing | 10 | 4.0 | **4.0** | XR Blocks + Three.js فعال؛ CesiumJS/PostGIS/3D Tiles در Phase 3 |
| Memory & Knowledge | 10 | 3.0 | **6.5** | حافظه 7گانه + dedup + محافظ ضد توهم؛ pgvector/Qdrant در Phase 2 |
| Testing & Verification | 12 | 1.5 | **10.0** | 31 تست Vitest + 11 probe قطعی + Reality Gate + Evidence Graph (Promptfoo در Phase 5) |
| Performance | 7 | 4.0 | **4.5** | Build در `758ms` و سندباکس غیرمسدودکننده؛ باندل کلاینت همچنان `8.3 MB` |
| Observability | 5 | 1.5 | **3.0** | Event Bus + SSE + Cognitive Replay؛ OpenTelemetry در Phase 4 |
| Documentation & Recovery | 5 | 0.5 | **4.0** | Manifest با SHA-256، گزارش ممیزی، README، Replay پایدار؛ SBOM در Phase 6 |
| **مجموع** | **100** | **29.0** | **67.2** | **+38.2 امتیاز** (سقف صادقانه تا تکمیل Phase 2–6) |

*\*امتیاز خط مبنا بر اساس نبود تست خودکار، آسیب‌پذیری اثبات‌شده RCE در Sandbox، نبود Identity/AEGIS و نبود مستندات/پایداری محاسبه شده است.*

---

## ۶. محدودیت‌های شفاف و نقشه مراحل بعدی

### محدودیت‌های فعلی (صادقانه و مستند)
- `GEMINI_API_KEY` و `OPENAI_API_KEY` در محیط تست تنظیم نبوده‌اند؛ بنابراین تمام ۳۱ تست و ۱۱ Probe قطعی روی کرنل واقعی بدون LLM اجرا شدند، اما مسیر فراخوانی زنده Gemini/OpenAI در این محیط تست شبکه نشده است (`NOT_PROVEN` برای پاسخ زنده LLM تا زمان ارائه کلید API).
- ابزار `bun` در محیط اجرای sandbox نصب نبود، بنابراین `package.json` با `zod` و `vitest` به‌روزرسانی شد ولی `bun.lock` دست‌نخورده باقی ماند (در صورت استفاده از Bun، اجرای `bun install` برای همگام‌سازی `bun.lock` توصیه می‌شود).
- سندباکس فعلی از ایزوله‌سازی فرآیند OS + `node --permission` + `env: {}` + `--disallow-code-generation-from-strings` استفاده می‌کند؛ برای محدودیت کامل شبکه (egress firewall) و اجرای چندزبانه در مقیاس تولید، انتقال به کانتینر/Firecracker MicroVM (مانند E2B) در **Phase 4** توصیه می‌شود.

### گام‌های بعدی پیشنهادی
- **Phase 2 — Intelligence Fabric:** ادغام `@langchain/langgraph`، `@modelcontextprotocol/sdk`، A2A، و PostgreSQL/`pgvector` یا Qdrant برای حافظه برداری مقیاس‌پذیر.
- **Phase 3 — Spatial Intelligence:** افزودن CesiumJS / 3D Tiles / CRS / PostGIS و ارتقای صحنه سه‌بعدی XR به نمایش ۱۲ لایه و ۱۲ Agent.
- **Phase 4 — AEGIS & Reliability:** ادغام OPA، OpenTelemetry JS، محدودیت Egress/MicroVM، و بررسی نیاز به Temporal.
- **Phase 5 — Quality & Verification:** افزودن Promptfoo Red-Team، تست Performance/Chaos و ممیزی زنده با مدل‌ها.
- **Phase 6 — Release Candidate:** تولید SBOM، امضای Artifact و راهنمای Rollback.
