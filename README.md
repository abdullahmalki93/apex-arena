# APEX ARENA

**شوتر منظور أول في المتصفّح. ملف واحد، بلا تثبيت، بلا إنترنت.**

حركة سريعة على طريقة Apex: انزلاق، قفز من الانزلاق، تسلّق حواف، منصّات قفز. ثلاث أسلحة لكل واحدة ارتداد وتشتّت مختلف، دروع تتجدّد، وموجات أعداء لا تنتهي.

![APEX ARENA](screenshots/00_menu.png)

## العب الآن

**<https://abdullahmalki93.github.io/apex-arena/>** — لا تحميل، لا تثبيت.

## التشغيل محلياً

- افتح `index.html` بنقرة مزدوجة.
- أو `start.bat` (سيرفر محلي بسيط، أنظف لبعض المتصفحات).
- أو `powershell -ExecutionPolicy Bypass -File serve.ps1 -Port 8099`

لا إنترنت، لا npm، لا بناء. Three.js r137 موجود محلياً في `vendor/`.

## التحكم

| المفتاح | الوظيفة |
|---|---|
| `WASD` | حركة |
| `SHIFT` | جري |
| `CTRL` / `C` | انزلاق أثناء الجري |
| `SPACE` | قفز — وأثناء الانزلاق يعطيك قفزة انزلاقية (Slide-Hop) |
| زر الفأرة الأيمن | تصويب دقيق ADS (تشتّت أقل، ارتداد أقل) |
| زر الفأرة الأيسر | إطلاق |
| `1` / `2` / `3` | تبديل السلاح (R-301 / R-99 / Peacekeeper) |
| `Q` | تبديل سريع |
| `R` | إعادة تلقيم |
| `ESC` | إيقاف مؤقت |

![Gameplay](screenshots/01_gameplay.png)

## الأنظمة

- **حركة:** تسارع، تحكم في الهواء، انزلاق على المنحدرات، تسلّق حواف تلقائي (Mantle)، ومنصّات قفز ترميك فوق الساحة.
- **قتال:** تصويب من الورك أو ADS، تشتّت يصغر مع التصويب، ارتداد رأسي/أفقي يتعافى مع الزمن، وضرر رأس ×1.8.
- **بقاء:** درع يتجدّد بعد 5.5 ثانية من آخر ضرر، صحة بعد 9.5 ثانية، والقتل يعيد جزءاً من الدرع.
- **أعداء:** يطاردون، يحيطون، يتفادون العوائق، ويطلقون رشقات مع خطوط تتبع مرئية.
- **موجات:** كل موجة تزيد العدد والقوة، والعدّاد لا يتوقف.
- **HUD:** صحة/درع، ذخيرة، شعيرة قتل، أرقام ضرر، علامة إصابة، ونقاط. أفضل نتيجة تُحفظ في `localStorage`.

## التخصيص

كل إعدادات السلاح في كائن `weapons` بأول `game.js`: الضرر، معدل النار، سعة المخزن، الارتداد، التشتّت، وزمن التلقيم. إعدادات الحركة في `updatePlayer(dt)`: السرعة، الجاذبية، قوة الانزلاق، والتحكم الجوي.

## البنية

```
index.html       الواجهة والقوائم
style.css        تنسيق HUD والقوائم
game.js          محرك اللعبة كامل (ساحة، حركة، سلاح، أعداء، موجات)
vendor/          Three.js r137 محلياً
screenshots/     لقطات للعرض
```

المحرك مكتوب بـ JavaScript خام بلا أطر ولا أدوات بناء: `renderer` واحد، `scene` واحد، حلقة تحديث واحدة، وجميع الأجسام مبنية من صناديق وأسطوانات. لا أصول خارجية ولا ملفات موديلات.

---

# English

A browser FPS built on Three.js r137 with zero build step: open `index.html`.

Movement à la Apex: sprint, slide, slide-hop, automatic ledge mantling, jump pads, air control. Three weapons with separate recoil, spread, magazine and reload timings. Regenerating shields, endless waves of AI that chase, flank, avoid obstacles and fire tracer bursts. Headshots deal ×1.8. Best score persists in `localStorage`.

The whole engine is plain JavaScript — one renderer, one scene, one update loop, all geometry built from boxes and cylinders at runtime. No assets, no model files, no framework.

Weapon tuning lives in the `weapons` object at the top of `game.js`; movement tuning lives in `updatePlayer(dt)`.

**Licence:** MIT for the game code (`LICENSE`). Three.js r137 in `vendor/` is Copyright (c) 2010-2022 three.js authors, also MIT.
