/* 慢慢说 · 雅思口语练习网站 —— 题库数据 */

/* ---------------- 口语要点 ---------------- */
const NOTES = {
  part1: {
    label: 'Part 1 回答结构与英文示例',
    title: 'Part 1 通用法则',
    lead: '每题 2–3 句、约 15–25 秒。先给答案，再补一句原因或细节；不要只答一个词，也不要背长段落。',
    chips: ['回答结构', '题型速查', '高级句式', '连接词', '救场句'],
    blocks: [
      {
        h: '一、三个高分结构（含开头和结尾）',
        sub: '1. A-D-E（答案 → 细节 → 延伸）',
        note: '最通用。先正面回答，再补一个具体细节，最后延伸到感受或对比。',
        table: {
          head: ['步骤', '句式'],
          rows: [
            ['A · 直接回答', 'Yeah, quite a lot. / Not really, to be honest. / It depends.'],
            ['D · 细节', 'I usually ... on weekends, mostly because ...'],
            ['E · 延伸', 'That’s probably why I ... / Compared with before, ...'],
            ['结尾 · 收束', 'So yeah, that’s pretty much it.']
          ]
        }
      },
      {
        sub: '2. P-P-F（观点 → 原因 → 感受）',
        note: '适合 Do you like / Why 类问题，考场上最省时间。',
        table: {
          head: ['步骤', '句式'],
          rows: [
            ['观点', 'I’d say I’m a big fan of ...'],
            ['原因', 'Mainly because it helps me ...'],
            ['感受', 'It just makes me feel ...'],
            ['收束', 'So that’s how I feel about it.']
          ]
        }
      },
      {
        sub: '3. 对比结构（Now vs. Then）',
        note: '适合 Has it changed / Did you ... when you were a child 类问题。',
        table: {
          head: ['步骤', '句式'],
          rows: [
            ['过去', 'When I was a kid, I used to ...'],
            ['转折', 'But these days I hardly ever ...'],
            ['原因', 'I guess it’s mainly down to ...'],
            ['收束', 'So things have changed quite a bit.']
          ]
        }
      },
      {
        h: '二、三个高频扣分点',
        list: [
          ['只答一个词', '“Yes.” / “No.” —— 考官无法判断语言水平，必须补足 2 句。'],
          ['背模板过长', '超过 30 秒仍不停，会被打断且显得不自然。'],
          ['全程一般现在时', '谈到过去经历要切换 used to / would / 过去式。']
        ]
      }
    ]
  },
  part2: {
    label: 'Part 2 六大踩分点',
    title: 'Part 2 通用法则',
    lead: '准备 1 分钟、陈述 1 分 40 秒到 2 分钟。卡片上的四个提示点必须全部覆盖，讲成一个有画面感的小故事。',
    chips: ['故事线', '时间轴', '细节感官', '情绪变化', '结尾升华'],
    blocks: [
      {
        h: '一、六大踩分点',
        table: {
          head: ['踩分点', '做法', '示例句'],
          rows: [
            ['1 · 开场定位', '一句话交代人 / 事 / 时间', 'The person I’d like to talk about is my aunt, who ...'],
            ['2 · 背景铺垫', '两句交代起因，制造画面', 'It all started about three years ago, when ...'],
            ['3 · 核心细节', '具体名词 + 数字，拒绝空泛', 'We spent roughly four hours on a tiny fishing boat.'],
            ['4 · 感受层', '写出情绪变化弧线', 'At first I was nervous, but halfway through I felt ...'],
            ['5 · 转折或冲突', '一个“但是”让故事不平', 'The tricky part was that ...'],
            ['6 · 收尾升华', '一句评价 + 一句影响', 'Looking back, it taught me that ...']
          ]
        }
      },
      {
        h: '二、时间分配（1 分 40 秒）',
        list: [
          ['0:00–0:15', '开场定位：人 / 事 / 时间 / 地点。'],
          ['0:15–0:50', '背景 + 核心细节：谁做了什么、具体数字。'],
          ['0:50–1:20', '感受与转折：当时的情绪、遇到的困难。'],
          ['1:20–1:40', '收尾：为什么难忘、对现在的影响。']
        ]
      },
      {
        h: '三、让答案“高级”的三个小技巧',
        list: [
          ['名词具体化', '不说 a lot of food，说 a bowl of hand-pulled noodles with chili oil。'],
          ['动词精确化', '不说 go to，说 wander around / squeeze into / stumble upon。'],
          ['结尾留一句', '不说 That’s all，说 That’s probably why it still sticks with me.']
        ]
      }
    ]
  },
  part3: {
    label: 'Part 3 通用法则',
    title: 'Part 3 通用法则',
    lead: '练习时参考 3–5 句、约 30–45 秒。多用 people / society，一个观点讲透，胜过三个观点罗列。',
    chips: ['回答结构', '题型速查', '高级句式', '连接词', '过渡与救场'],
    blocks: [
      {
        h: '一、三个高分结构（含开头和结尾）',
        sub: '1. A-R-E-C',
        note: '观点 → 原因 → 例子或解释 → 让步或结论。按需取用，不必每次走完；Why 题优先解释原因。',
        table: {
          head: ['步骤', '句式'],
          rows: [
            ['开头 · 亮观点', 'Well, as far as I’m concerned, ... / I’d say yes, to a large extent.'],
            ['R · 原因', 'The main reason is that ... / This largely comes down to ...'],
            ['E · 例子 / 解释', 'Take ... for example. / This is largely because ...'],
            ['C · 让步', 'That said, ... / Admittedly, there are exceptions.'],
            ['结尾 · 收回观点', 'So all in all, I’d say ... / So yeah, that’s basically how I see it.']
          ]
        }
      },
      {
        sub: '2. 双边讨论（Do you agree or disagree）',
        note: '先承认对立面一半的道理，再给出自己的判断，显得思考成熟。',
        table: {
          head: ['步骤', '句式'],
          rows: [
            ['承认', 'There’s obviously some truth in that, since ...'],
            ['转折', 'But I still lean towards the view that ...'],
            ['支撑', 'What really matters here is ...'],
            ['收束', 'So on balance, I’d come down on the side of ...']
          ]
        }
      },
      {
        h: '二、四个万能思考角度',
        list: [
          ['个人层面', '时间、金钱、精力、情绪、健康。'],
          ['社会层面', '效率、公平、就业、代际差异。'],
          ['科技层面', '便利 vs. 依赖、隐私、注意力。'],
          ['时间维度', '十年前 / 现在 / 十年后怎么变。']
        ]
      },
      {
        h: '三、没听清或卡住时的救场句',
        list: [
          ['没听清', 'Sorry, could you rephrase the question a little?'],
          ['需要思考', 'That’s an interesting question — let me think for a second.'],
          ['一时想不起词', 'It’s kind of like a ... you know, the thing that ...'],
          ['跑题拉回', 'Anyway, going back to what you asked ...']
        ]
      }
    ]
  }
};

/* ---------------- 高分表达 ---------------- */
const EXPRESSIONS = [
  {
    name: '自然与放松',
    items: ['listen to the birds', 'enjoy the peaceful surroundings', 'take long walks along the river', 'short walks', 'hike', 'excite and rewarding', 'a form of self-expression', 'What I admire most']
  },
  {
    name: '逃离与喘息',
    items: ['stop by the water', 'breathe in the fresh air', 'go on a longer hike', 'escape the noise and pressure of city life', 'give it a shot', 'step outside her comfort zone', 'creativity and confidence', 'make the most of our different strengths']
  },
  {
    name: '态度与评价',
    items: ['I’m a big fan of', 'it grows on you', 'worth every penny', 'a bit of a mixed bag', 'not really my cup of tea', 'it totally lives up to the hype', 'I can take it or leave it', 'hands down the best']
  },
  {
    name: '程度与趋势',
    items: ['to a large extent', 'more often than not', 'by and large', 'a growing number of', 'it’s become part and parcel of life', 'there’s a fine line between', 'it boils down to', 'the flip side of that is']
  }
];

/* ---------------- Part 1 ---------------- */
const PART1 = [
  {
    id: 'p1-01', name: '学习与工作', en: 'Work & Study',
    qs: [
      { zh: '你现在是学生还是已经工作了？', en: 'Are you a student or do you work?', a: 'I’m a full-time student at a university in Xi’an, majoring in computer science. I’m in my final year now, so most of my time goes into my graduation project and job hunting.' },
      { zh: '你觉得你的专业难吗？', en: 'Is your subject difficult?', a: 'Honestly, yes — the maths part took me a while to get my head around. But once I got used to the pace, it became quite enjoyable, especially the hands-on projects.' },
      { zh: '你更喜欢线上学习还是线下上课？', en: 'Do you prefer studying online or in a classroom?', a: 'I’d say a classroom works better for me, mainly because I get distracted easily at home. That said, online courses are handy when I want to rewatch a lecture.' }
    ]
  },
  {
    id: 'p1-02', name: '家乡', en: 'Hometown',
    qs: [
      { zh: '你的家乡在哪里？', en: 'Where is your hometown?', a: 'My hometown is a small city in Shaanxi, about an hour’s drive from Xi’an. It’s famous for its apples and for an old temple that dates back hundreds of years.' },
      { zh: '你喜欢你的家乡吗？', en: 'Do you like your hometown?', a: 'Yeah, quite a lot. It’s much quieter than the city I study in, and the food is honestly unbeatable — my grandma’s noodles alone are worth the trip back.' },
      { zh: '你的家乡这些年有什么变化？', en: 'Has your hometown changed much?', a: 'Definitely. When I was a kid there was only one shopping mall, but now there are several and a high-speed rail station. It feels more modern, though a bit less familiar.' }
    ]
  },
  {
    id: 'p1-03', name: '住所', en: 'Accommodation',
    qs: [
      { zh: '你住在哪里？', en: 'Where do you live now?', a: 'I live in a university dorm with three roommates, on the fourth floor facing a small garden. It’s nothing fancy, but the location is brilliant — five minutes from the library.' },
      { zh: '你最喜欢你房间的哪一点？', en: 'What do you like most about your room?', a: 'Probably the window. In the late afternoon the sunlight comes straight in, and I usually read there with a cup of tea. It’s the one spot where I can properly switch off.' },
      { zh: '你以后想住在什么样的房子里？', en: 'What kind of home would you like in the future?', a: 'Something small but bright, ideally with a balcony where I could grow a few plants. I don’t need a big place — I’d rather spend the money on travelling.' }
    ]
  },
  {
    id: 'p1-04', name: '日常作息', en: 'Daily Routine',
    qs: [
      { zh: '你的一天通常是怎么安排的？', en: 'What does your typical day look like?', a: 'I usually get up around seven, have a quick breakfast, and head to the lab. Most of the afternoon goes to coding, and I try to squeeze in half an hour of running before dinner.' },
      { zh: '你早上效率高还是晚上效率高？', en: 'Are you more productive in the morning or at night?', a: 'Definitely in the morning. My brain is sharpest before ten, so I save the tricky tasks for then. By nine in the evening I’m pretty much useless.' },
      { zh: '你觉得你的作息健康吗？', en: 'Do you think your routine is healthy?', a: 'Not entirely, to be honest. I eat fairly well and exercise a bit, but I go to bed far too late, usually past one. It’s something I keep telling myself to fix.' }
    ]
  },
  {
    id: 'p1-05', name: '天气与季节', en: 'Weather',
    qs: [
      { zh: '你最喜欢哪个季节？', en: 'Which season do you like best?', a: 'Autumn, hands down. The temperature sits around twenty degrees, the sky is clear, and the city smells of osmanthus. It’s the only time of year I actually enjoy being outdoors.' },
      { zh: '你所在城市的天气怎么样？', en: 'What’s the weather like in your city?', a: 'Pretty extreme, actually. Summers are scorching — well over thirty-five degrees — and winters are dry and cold. Spring and autumn are short but lovely.' },
      { zh: '天气会影响你的心情吗？', en: 'Does the weather affect your mood?', a: 'A little. Grey, drizzly days make me sluggish, so I usually stay in and work. But a sunny morning completely changes my energy — I even walk to class instead of taking the bus.' }
    ]
  },
  {
    id: 'p1-06', name: '饮食', en: 'Food',
    qs: [
      { zh: '你最喜欢吃什么？', en: 'What’s your favourite food?', a: 'I’m a big fan of noodles — hand-pulled ones with chili oil and a bit of beef. I could honestly eat them three times a week and never get bored.' },
      { zh: '你经常自己做饭吗？', en: 'Do you often cook?', a: 'Not as often as I’d like. I manage a decent tomato-and-egg stir-fry and a couple of noodle dishes, but with my schedule, canteen food wins most weekdays.' },
      { zh: '你会尝试新的食物吗？', en: 'Are you adventurous with food?', a: 'Fairly adventurous. I’ll try almost anything once, as long as it’s not too spicy. Last month I tried raw octopus in a Korean restaurant — once was enough.' }
    ]
  },
  {
    id: 'p1-07', name: '运动与健身', en: 'Sports',
    qs: [
      { zh: '你平时做什么运动？', en: 'What sports do you do?', a: 'Mostly running and table tennis. I try to run three times a week, around five kilometres, and I play ping-pong with my classmates on Friday afternoons.' },
      { zh: '你小时候运动多吗？', en: 'Did you do much sport as a child?', a: 'Quite a lot, actually. My parents signed me up for badminton lessons when I was eight, and I stuck with it for nearly five years. It gave me a habit I still have.' },
      { zh: '你觉得运动重要吗？', en: 'Do you think exercise is important?', a: 'Absolutely. For me it’s less about fitness and more about my head — after a run I can concentrate for hours. Without it I get restless and sleep badly.' }
    ]
  },
  {
    id: 'p1-08', name: '音乐', en: 'Music',
    qs: [
      { zh: '你喜欢什么类型的音乐？', en: 'What kind of music do you like?', a: 'Mainly acoustic folk and a bit of jazz. Anything with a real instrument and a quiet vocal works for me — I find loud electronic music a bit exhausting.' },
      { zh: '你什么时候听音乐？', en: 'When do you listen to music?', a: 'Almost always when I’m working on something repetitive, like cleaning or commuting. But when I’m writing, silence is better — lyrics pull my attention away.' },
      { zh: '你会乐器吗？', en: 'Can you play any instrument?', a: 'I can play the guitar, though only at a fairly basic level. I taught myself from videos during my first year, and I still strum a few songs when I’m stressed.' }
    ]
  },
  {
    id: 'p1-09', name: '电影与剧集', en: 'Movies',
    qs: [
      { zh: '你喜欢看电影吗？', en: 'Do you like watching films?', a: 'Yeah, a lot — though I rarely make it to the cinema these days. I usually watch one on my laptop at the weekend, mostly thrillers or slow character-driven dramas.' },
      { zh: '你更喜欢在家看还是去影院？', en: 'Do you prefer watching at home or at the cinema?', a: 'The cinema, if the film deserves it. A big screen and proper sound make a difference for action films. For anything I might pause and rewind, home is far comfier.' },
      { zh: '你最近看过什么好电影？', en: 'Have you seen any good films recently?', a: 'I rewatched an old Japanese film about a shy student and a teacher — quiet, but it stayed with me for days. I tend to prefer that over big blockbusters.' }
    ]
  },
  {
    id: 'p1-10', name: '阅读', en: 'Reading',
    qs: [
      { zh: '你平时读书吗？', en: 'Do you read much?', a: 'Not as much as I’d like, but I try to read twenty minutes before bed. Mostly non-fiction — popular science and essays — because they’re easy to dip in and out of.' },
      { zh: '你小时候喜欢读书吗？', en: 'Did you enjoy reading as a child?', a: 'Yes, obsessively. I went through a phase of reading comic books under the covers with a torch, which probably explains why I now need glasses.' },
      { zh: '你觉得纸质书会消失吗？', en: 'Will paper books disappear one day?', a: 'I doubt it. E-readers are convenient, but a paper book has weight and smell and margin notes. There’s something about finishing one that a screen can’t quite copy.' }
    ]
  },
  {
    id: 'p1-11', name: '旅行', en: 'Travel',
    qs: [
      { zh: '你喜欢旅行吗？', en: 'Do you enjoy travelling?', a: 'Very much so, though I don’t get to do it often. I prefer slow travel — staying four or five days in one small town rather than rushing through five cities.' },
      { zh: '你更喜欢海边还是山里？', en: 'Do you prefer the sea or the mountains?', a: 'The mountains. I like the cool air and the long walks, and there’s far less noise. The sea is beautiful, but after two days I run out of things to do.' },
      { zh: '你旅行时喜欢拍照吗？', en: 'Do you take a lot of photos when you travel?', a: 'A few, but not hundreds. I’ve started leaving my phone in my pocket more and just sitting somewhere for half an hour. Those memories seem to stick better.' }
    ]
  },
  {
    id: 'p1-12', name: '交通出行', en: 'Transport',
    qs: [
      { zh: '你平时怎么上学？', en: 'How do you get to school?', a: 'By bike, mostly. It takes about twelve minutes and saves me the queue at the bus stop. In winter, when it’s icy, I switch to the campus shuttle.' },
      { zh: '你觉得你城市的公共交通怎么样？', en: 'What do you think of public transport in your city?', a: 'Pretty good, actually. The metro is clean and cheap, and you can get almost anywhere for two yuan. The only downside is how packed it gets at rush hour.' },
      { zh: '你以后想买车吗？', en: 'Would you like to buy a car?', a: 'Eventually, maybe. But in a city like this, parking and traffic make it more of a burden than a luxury. For now I’d rather use ride-hailing apps.' }
    ]
  },
  {
    id: 'p1-13', name: '手机与科技', en: 'Technology',
    qs: [
      { zh: '你每天用手机多久？', en: 'How much time do you spend on your phone?', a: 'Too much, probably three or four hours a day. Most of it is messaging and short videos, which I’m trying to cut down by keeping the phone in a drawer while I study.' },
      { zh: '你觉得手机让生活更好了吗？', en: 'Has the phone made life better?', a: 'On balance, yes. Navigation, payments, staying in touch — everything is faster. The flip side is that it’s hard to be bored, and I think boredom is where ideas come from.' },
      { zh: '你最常用哪个 App？', en: 'Which app do you use most?', a: 'Probably a note-taking app. I jot down everything there — shopping lists, half-finished ideas, English phrases I want to remember. It’s become my second brain.' }
    ]
  },
  {
    id: 'p1-14', name: '朋友', en: 'Friends',
    qs: [
      { zh: '你有很多朋友吗？', en: 'Do you have many friends?', a: 'A handful of close ones and a much larger circle of acquaintances. I’d rather have three people I can call at midnight than thirty I only wave at.' },
      { zh: '你和朋友通常一起做什么？', en: 'What do you usually do with your friends?', a: 'Nothing elaborate — eat, walk, play ping-pong, complain about deadlines. The best evenings are the ones where we end up talking on a bench until the dorm locks up.' },
      { zh: '你觉得交朋友容易吗？', en: 'Is it easy to make friends?', a: 'As a child, yes — you just shared a toy. As an adult it takes effort, because everyone’s busy. Joining a club or a sports group is still the easiest way in.' }
    ]
  },
  {
    id: 'p1-15', name: '购物', en: 'Shopping',
    qs: [
      { zh: '你喜欢购物吗？', en: 'Do you enjoy shopping?', a: 'In small doses. I like buying things I’ve researched for weeks, but wandering around a mall for hours drains me. Online is easier — though I do return a lot.' },
      { zh: '你更喜欢线上还是线下购物？', en: 'Do you prefer shopping online or in shops?', a: 'It depends on the item. For books and daily supplies, online wins on price. For shoes and clothes, I need to try them on — sizing is too unpredictable.' },
      { zh: '你买东西会看评价吗？', en: 'Do you read reviews before buying?', a: 'Always, and I read the negative ones first. Three-star reviews tend to be the most honest — people explain exactly where the product falls short.' }
    ]
  },
  {
    id: 'p1-16', name: '节日与庆祝', en: 'Festivals',
    qs: [
      { zh: '你最喜欢哪个节日？', en: 'What’s your favourite festival?', a: 'The Spring Festival, mostly because of the food and the noise. My whole family crowds into my grandmother’s kitchen, and nobody is allowed to leave before midnight.' },
      { zh: '现在的节日和以前有什么不同？', en: 'How have festivals changed?', a: 'Quite a bit. We used to set off fireworks in the street; now it’s mostly red packets sent through phones. Convenient, but some of the excitement has gone.' },
      { zh: '你会送礼物吗？', en: 'Do you give gifts during festivals?', a: 'I do, but I’m terrible at it. I usually end up buying something practical — a good pen, a warm scarf — because I’d rather give something that gets used.' }
    ]
  },
  {
    id: 'p1-17', name: '宠物与动物', en: 'Animals',
    qs: [
      { zh: '你养宠物吗？', en: 'Do you have a pet?', a: 'Not now, because my dorm doesn’t allow it. But we had a cat at home for eleven years, and I still catch myself looking for her on the sofa.' },
      { zh: '你喜欢什么动物？', en: 'What animals do you like?', a: 'Cats, obviously, but also birds. I like that they’re independent — you can’t really train a cat to be grateful, and I find that honest.' },
      { zh: '你觉得孩子应该养宠物吗？', en: 'Should children keep pets?', a: 'I think so, with adult help. A pet teaches you that something depends on you, which is a lesson no lecture can deliver. It also, sadly, teaches you about loss.' }
    ]
  },
  {
    id: 'p1-18', name: '时间管理', en: 'Time Management',
    qs: [
      { zh: '你擅长安排时间吗？', en: 'Are you good at managing your time?', a: 'Reasonably. I plan the week every Sunday and block out study sessions, though I almost always underestimate how long things take. The plan is 70% accurate.' },
      { zh: '你用过什么时间管理工具？', en: 'Do you use any time-management tools?', a: 'A paper notebook and a timer. The Pomodoro method works well for me — twenty-five minutes of work, five minutes of standing up — because it makes big tasks feel small.' },
      { zh: '你觉得忙碌是好事吗？', en: 'Is being busy a good thing?', a: 'Only if the busyness has a purpose. I’ve had weeks where I was exhausted and achieved nothing. Now I’d rather do three things properly than ten things badly.' }
    ]
  }
];

/* ---------------- Part 2 ---------------- */
const PART2 = [
  {
    id: 'p2-01', name: '一个擅长做饭的人', en: 'A person who cooks well', words: 168,
    cue: 'Describe a person who is good at cooking.',
    bullets: ['who this person is', 'how you know them', 'what they usually cook', 'and explain why you think they cook well'],
    a: 'The person I’d like to talk about is my aunt, who lives in a small town about two hours from my city. I’ve known her all my life, obviously, but it was only in my teens that I realised how good she actually is.\n\nIt all started one summer when I stayed with her for three weeks. Every morning she’d be up at six, kneading dough on the kitchen table, and by seven there’d be fresh noodles and a pot of tomato soup on the stove. She never used a recipe. She’d taste something, frown slightly, add a pinch of salt, and it would be perfect.\n\nThe tricky part is that her kitchen is tiny — barely two square metres of counter space — and she still manages four dishes at once. I once tried to help and ended up burning the garlic.\n\nLooking back, what makes her cooking special isn’t technique. It’s that she cooks for people, not for photos. That’s probably why every meal at her place still sticks with me.'
  },
  {
    id: 'p2-02', name: '一次难忘的旅行', en: 'A memorable trip', words: 175,
    cue: 'Describe a trip you remember well.',
    bullets: ['where you went', 'who you went with', 'what you did there', 'and explain why it was memorable'],
    a: 'I’d like to talk about a trip I took to a small mountain village in southern Shaanxi, about two years ago, with two classmates from my lab.\n\nWe went in late October, mainly because we’d all just survived a brutal exam period and needed to disappear for a few days. The village had maybe forty households, one guesthouse, and no streetlights.\n\nThe first evening we climbed to a ridge to watch the sunset. We’d completely misjudged the distance and ended up walking back in total darkness with one phone torch between the three of us. At first I was nervous — one wrong step and we’d be in a ditch — but halfway down we started laughing at how ridiculous it was, and the fear just evaporated.\n\nLooking back, it taught me that the trips I remember aren’t the comfortable ones. It’s the small disasters that make a place stay with you.'
  },
  {
    id: 'p2-03', name: '一件让你自豪的事', en: 'Something you are proud of', words: 170,
    cue: 'Describe something you did that you felt proud of.',
    bullets: ['what you did', 'when you did it', 'how difficult it was', 'and explain why you felt proud'],
    a: 'The thing I’m most proud of is finishing a half marathon last spring, which honestly still surprises me.\n\nI signed up on a whim in January, when I could barely run three kilometres without stopping. The training was grim — I ran in the cold at nine at night because that was the only free hour, and for the first month my legs ached constantly.\n\nWhat made it hard wasn’t the distance itself but the boredom and the weather. There were weeks when I skipped three sessions in a row and told myself it didn’t matter.\n\nOn race day it rained. Around the sixteenth kilometre my calf started cramping, and I seriously considered walking off. I didn’t, and I crossed the line in two hours and four minutes.\n\nLooking back, the time doesn’t matter at all. What stays with me is that I kept showing up when nobody was watching.'
  },
  {
    id: 'p2-04', name: '一个安静的地方', en: 'A quiet place you like', words: 158,
    cue: 'Describe a quiet place you like to go to.',
    bullets: ['where it is', 'how often you go there', 'what you do there', 'and explain why you like it'],
    a: 'There’s a small reading room on the fourth floor of my university library that I go to at least twice a week.\n\nIt’s nothing special to look at — twelve wooden desks, a window facing a row of plane trees, and a radiator that clanks all winter. But almost nobody knows it exists, because you have to walk through the periodicals section to find it.\n\nI usually go in the late afternoon, when the light comes in sideways. I read, or write, or sometimes just sit with a cup of tea and do nothing at all.\n\nWhat I like most is the silence — not the stiff, uncomfortable silence of a silent carriage, but the soft kind, where you can hear pages turning and someone’s pen scratching. I always leave feeling like my head has been tidied up.'
  },
  {
    id: 'p2-05', name: '一个对你影响很大的人', en: 'A person who influenced you', words: 172,
    cue: 'Describe a person who has influenced you a lot.',
    bullets: ['who this person is', 'how they influenced you', 'what you learned from them', 'and explain how it changed you'],
    a: 'The person I’d like to talk about is my high school physics teacher, Mr. Wang, who was about fifty when he taught me.\n\nHe was famous for two things: never using a textbook, and never raising his voice. He’d walk into the room, draw one diagram on the board, and spend the whole lesson asking us questions about it.\n\nWhat influenced me most was how he handled being wrong. Once I pointed out an error in his calculation in front of the class, and instead of being embarrassed he stopped, looked at the board for a full minute, and said, “You’re right. Let me redo it.” Then he did.\n\nI was sixteen and it genuinely changed something in me. Before that I thought being smart meant never being caught out. Afterwards I started asking questions in every class I took.\n\nLooking back, that single moment did more for my confidence than any grade ever did.'
  },
  {
    id: 'p2-06', name: '一项想学的新技能', en: 'A skill you want to learn', words: 160,
    cue: 'Describe a skill you would like to learn.',
    bullets: ['what the skill is', 'why you want to learn it', 'how you would learn it', 'and explain how it might help you'],
    a: 'The skill I’d most like to learn is proper photography — not phone snapshots, but actually understanding light and composition.\n\nMy reason is fairly practical: I travel a bit, and I always come home disappointed. I’ll see a street at dusk that looks extraordinary, take a photo, and it turns into a grey blur. The gap between what I see and what I capture bothers me.\n\nIf I were to learn it, I’d start with a used camera and a structured course rather than random videos. I’d give myself assignments — one subject, fifty shots, then compare them — because I learn far better from doing than from watching.\n\nBeyond the photos themselves, I think it would help me slow down. You can’t photograph well while rushing, and I could use the excuse to look at things properly.'
  },
  {
    id: 'p2-07', name: '一次改变计划的经历', en: 'A time you changed your plan', words: 165,
    cue: 'Describe a time when you had to change your plan.',
    bullets: ['what the original plan was', 'why you changed it', 'what you did instead', 'and explain how you felt about it'],
    a: 'Last summer I had planned to spend two months interning in Shenzhen. I’d signed the offer, booked a room, and told everyone.\n\nThen, three weeks before I was due to fly, my grandfather was hospitalised. It wasn’t immediately life-threatening, but someone had to be at home, and my parents both work full time.\n\nSo I withdrew from the internship and stayed in my hometown for six weeks, mostly sitting in a hospital corridor with a laptop, doing freelance work in the gaps. It wasn’t glamorous.\n\nAt first I felt like I was falling behind — everyone else was posting office photos. But by the third week I’d stopped comparing. I was reading to my grandfather in the afternoons, and we talked more in those six weeks than in the previous six years.\n\nLooking back, it’s the one plan I’m glad I broke.'
  },
  {
    id: 'p2-08', name: '一件常用的物品', en: 'A useful item you own', words: 152,
    cue: 'Describe something you use often that is useful.',
    bullets: ['what it is', 'how long you have had it', 'how you use it', 'and explain why it is useful to you'],
    a: 'The item I’d like to describe is a battered notebook I’ve carried around for about three years.\n\nIt’s nothing expensive — a hardback A5 with a dark green cover, held together now by two rubber bands. The corners are frayed and there’s a coffee ring on page forty.\n\nI use it for everything: lecture notes, half-finished ideas, English phrases I want to reuse, and a running list of books people recommend. There’s no structure to it at all, which is exactly why it works — I never feel pressure to keep it tidy.\n\nIts real usefulness is that it slows me down. Typing is too fast; my thoughts slip past. Writing by hand forces me to finish a sentence, and half the time I discover I didn’t actually know what I meant until I saw it on paper.'
  },
  {
    id: 'p2-09', name: '一个重要的决定', en: 'An important decision', words: 168,
    cue: 'Describe an important decision you made.',
    bullets: ['what the decision was', 'when you made it', 'who helped you', 'and explain why it was important'],
    a: 'The most important decision I’ve made was choosing my major, which I settled on in my last year of high school.\n\nAt the time I was torn between two things I liked equally: physics, which I was good at, and computer science, which I found more exciting but far harder. My teacher told me to pick the one I’d still be curious about at 2 a.m.\n\nThe deciding moment wasn’t dramatic. I spent a weekend building a tiny program that could sort my music collection, and I remember looking up and realising four hours had passed without me noticing.\n\nThat settled it. I chose computer science and, four years later, I still get that same feeling when something finally compiles.\n\nLooking back, the decision mattered less for the career than for the proof it gave me: I can trust my own curiosity when the advice runs out.'
  },
  {
    id: 'p2-10', name: '一次帮助别人的经历', en: 'A time you helped someone', words: 158,
    cue: 'Describe a time when you helped someone.',
    bullets: ['who you helped', 'what the situation was', 'what you did', 'and explain how you felt'],
    a: 'Last winter I helped an elderly woman who had fallen at a bus stop near my campus.\n\nIt was around seven in the evening and freezing. She’d slipped on a patch of ice and was sitting on the ground, more embarrassed than hurt, with a bag of oranges split open around her.\n\nI knelt down, asked whether anything hurt, and waited for her to tell me rather than pulling her up — my mother is a nurse and that lesson stuck. Then I helped her onto the bench, called her son, and picked up the oranges.\n\nWe sat together for about twenty minutes. She told me she was seventy-eight and had been shopping for her grandson.\n\nWhat I remember isn’t pride. It’s how quickly a crowd formed and how nobody quite knew what to do. I felt less like a hero than like someone who happened to remember the right thing.'
  },
  {
    id: 'p2-11', name: '一个有趣的传统', en: 'An interesting tradition', words: 160,
    cue: 'Describe an interesting tradition in your country.',
    bullets: ['what it is', 'when it happens', 'how people celebrate it', 'and explain why you find it interesting'],
    a: 'I’d like to talk about a tradition in my hometown that happens on the fifteenth day of the first lunar month — the Lantern Festival walk.\n\nOn that evening, almost everyone in the old town walks a fixed loop through the streets carrying a paper lantern, and the route passes seven small temples. You’re supposed to stop at each one, light a stick of incense, and say nothing at all.\n\nThe interesting part is the silence. For about two hours, a town of several thousand people walks together without speaking, and the only sounds are footsteps and paper rustling. Children find it unbearable, which is half the fun.\n\nNobody can quite explain where it comes from — the oldest residents say it’s about guiding lost spirits home.\n\nI find it interesting because it’s a collective ritual that asks for nothing: no purchase, no performance, just a shared hour of quiet.'
  },
  {
    id: 'p2-12', name: '一个想再去的地方', en: 'A place you want to visit again', words: 155,
    cue: 'Describe a place you visited before and would like to visit again.',
    bullets: ['where it is', 'when you went there', 'what you did', 'and explain why you want to go back'],
    a: 'The place I’d most like to go back to is a small coastal town in Fujian that I visited three years ago, almost by accident — my bus broke down there.\n\nI ended up staying two nights instead of two hours. The town had one street of shophouses, a fishing harbour, and a temple on the hill with a view of the whole bay.\n\nWhat I did mostly was nothing: I ate oyster omelettes at a stall, watched the boats come in at five, and walked the same loop three times a day.\n\nI’d like to go back because I saw it in the wrong frame of mind. I was impatient then, checking my phone every ten minutes, and I remember thinking the place was “a bit boring”.\n\nNow I’d give a lot for two boring days. That’s the real reason I want to return — to see whether the town was slow, or whether I was just too fast.'
  }
];

/* ---------------- Part 3 ---------------- */
const PART3 = [
  {
    id: 'p3-01', name: '人际关系与沟通', en: 'Relationships & communication',
    qs: [
      { zh: '为什么有些人比其他人更擅长交朋友？', en: 'Why are some people better at making friends than others?', a: 'Well, as far as I’m concerned, it comes down to two things: curiosity and tolerance for awkwardness. People who make friends easily tend to ask real questions and aren’t afraid of a pause in the conversation. Take my roommate, for example — he’ll talk to anyone at a bus stop. That said, I don’t think it’s purely a personality trait; it’s a skill you can practise.' },
      { zh: '科技让人与人之间的关系更近还是更远？', en: 'Has technology brought people closer or pushed them apart?', a: 'I’d say both, but not in equal measure. On the surface we’re far more connected — I can call my grandmother from another continent. But the flip side is that presence has become optional; people sit together and scroll. So it extends the reach of relationships while thinning their depth.' },
      { zh: '同事之间能成为真正的朋友吗？', en: 'Can colleagues become real friends?', a: 'To a large extent, yes, though it depends on the workplace. Where people share pressure and solve problems together, friendship grows naturally. But there’s always a limit, because promotion puts you in competition. So I’d say work friendships are real, just carefully bounded.' }
    ]
  },
  {
    id: 'p3-02', name: '工作与职场', en: 'Work & career',
    qs: [
      { zh: '为什么现在很多年轻人频繁换工作？', en: 'Why do young people change jobs so often?', a: 'The main reason is that the trade has changed. A generation ago, staying twenty years in one company meant security; now it can mean stagnation. Young people also compare themselves online, so they always know what they’re missing. That said, constant switching has a cost — you rarely get deep enough to be genuinely good at something.' },
      { zh: '高薪工作和喜欢的工作，哪个更重要？', en: 'Which matters more, a high salary or work you enjoy?', a: 'Honestly, it depends on where you are in life. If you’re supporting a family, money is not negotiable — it buys peace of mind. But over ten or fifteen years, doing something you find meaningless tends to erode you. So I’d choose interest, provided the salary clears a reasonable baseline.' },
      { zh: '远程办公是好还是坏？', en: 'Is remote work a good thing?', a: 'It’s a mixed bag. It saves commuting time and gives people real control over their day, which for parents is enormous. The problem is that work loses its edges and spills into the evening. So the ideal is probably hybrid — two or three days together for the human part, the rest at home.' }
    ]
  },
  {
    id: 'p3-03', name: '目标、决策与时间管理', en: 'Goals & decisions',
    qs: [
      { zh: '为什么人们很难坚持新年目标？', en: 'Why do people find it hard to keep New Year resolutions?', a: 'Mostly because the goal is a feeling rather than a system. “Get fit” is not a plan; “run three times a week at seven” is. People also set goals in January, when they’re rested and optimistic, and forget that February is dark and busy. So the fix isn’t more willpower — it’s a smaller, scheduled commitment.' },
      { zh: '重要决定应该自己做还是听别人建议？', en: 'Should important decisions be made alone or with advice?', a: 'I think you should collect advice and make the decision alone. Other people can see your blind spots, but they can’t feel your trade-offs. When I chose my major, three teachers gave me three different answers, and all of them were reasonable. In the end the only question that mattered was which one I’d still be curious about at midnight.' },
      { zh: '现代人为什么总觉得时间不够？', en: 'Why do modern people always feel short of time?', a: 'Because the boundary between work and life has collapsed. A phone means you’re always reachable, so the day never truly ends. We also fill every gap with content, so we never experience the empty hours that used to make time feel long. Ironically, being efficient has made us feel more pressed.' }
    ]
  },
  {
    id: 'p3-04', name: '性格、情绪与适应', en: 'Personality & emotions',
    qs: [
      { zh: '性格是天生的还是后天形成的？', en: 'Is personality born or made?', a: 'Both, but I’d give the edge to experience. You can clearly see temperament in babies — some are calm, some are reactive. Yet the same person can become far more sociable after a few years in a job that forces it. So I see personality as a starting point rather than a sentence.' },
      { zh: '压力对人是好事还是坏事？', en: 'Is stress good or bad for people?', a: 'It depends on the dose and the duration. Short bursts sharpen you — I write much better the night before a deadline. Chronic stress, though, quietly damages sleep, memory and mood. So the goal isn’t a stress-free life; it’s stress that ends.' },
      { zh: '人们应该如何面对失败？', en: 'How should people deal with failure?', a: 'First, by separating the outcome from the identity. Failing an exam means you were unprepared, not that you’re stupid. Second, by extracting one specific lesson — vague self-criticism teaches nothing. Admittedly that’s easier said than done, especially when the failure is public.' }
    ]
  },
  {
    id: 'p3-05', name: '科技、互联网与信息', en: 'Technology & information',
    qs: [
      { zh: '互联网上的信息可信吗？', en: 'Can we trust information online?', a: 'Only after checking who benefits from it being believed. The infrastructure is fine; the incentive is the problem — attention pays, accuracy often doesn’t. So I cross-check anything important against two independent sources, and I’m far more suspicious of content that makes me angry, because outrage travels fastest.' },
      { zh: '人工智能会取代很多工作吗？', en: 'Will AI replace many jobs?', a: 'It will replace tasks faster than jobs. The roles that disappear entirely tend to be routine and text-based; the ones that survive are those requiring judgement, trust or physical presence. So the realistic risk isn’t mass unemployment — it’s a painful gap while people retrain.' },
      { zh: '孩子应该什么时候拥有手机？', en: 'At what age should children get a phone?', a: 'I’d say around twelve or thirteen, and with conditions. Before that, a phone mostly delivers content a child isn’t equipped to handle. But the age matters less than the rules — no phone at the dinner table, no phone in the bedroom — because those shape the habit.' }
    ]
  },
  {
    id: 'p3-06', name: '教育、学习与成长', en: 'Education & learning',
    qs: [
      { zh: '学校应该更重视考试成绩还是能力？', en: 'Should schools focus more on exams or on skills?', a: 'Ideally both, but exams currently crowd out everything else. They measure recall and discipline well, and those matter. What they miss is collaboration, judgement and the ability to ask a good question. So I’d keep exams but shrink their weight, and assess projects properly.' },
      { zh: '成年人还有必要持续学习吗？', en: 'Do adults need to keep learning?', a: 'Absolutely — not for credentials, but for relevance. Most of what I learned in my first year is already outdated. The people who stay valuable are the ones who can learn something new in a month. So continuous learning is less a virtue now than a survival skill.' },
      { zh: '出国留学值得吗？', en: 'Is studying abroad worth it?', a: 'It’s worth it if you go for the right reason. For language and independence, almost nothing compares. But as a pure investment in salary, the maths is often poor. So I’d say go if you’re curious about how other people live — not if you’re buying a certificate.' }
    ]
  },
  {
    id: 'p3-07', name: '城市、环境与生活', en: 'Cities & environment',
    qs: [
      { zh: '为什么很多人想住在大城市？', en: 'Why do so many people want to live in big cities?', a: 'Mainly because cities concentrate opportunity — jobs, hospitals, universities, people who do what you do. For a young person, that density is electrifying. The cost is space and time; you trade a flat for a commute. So people move in for the possibility, and some move out for the peace.' },
      { zh: '个人能为环境做什么？', en: 'What can individuals do for the environment?', a: 'Honestly, less than we’re told. Sorting rubbish is good, but one factory outweighs a neighbourhood of careful households. That said, individual choices shape demand, and demand moves markets. So the sensible position is: do the small things, but don’t let them substitute for voting and pressing for policy.' }
    ]
  },
  {
    id: 'p3-08', name: '文化、媒体与审美', en: 'Culture & media',
    qs: [
      { zh: '传统应该被完整保留吗？', en: 'Should traditions be preserved exactly as they are?', a: 'No, and they never have been. Traditions that survive are the ones that adapted — festivals dropped fireworks, added phones and kept the family dinner. Freezing a tradition turns it into a museum piece, which is a polite way of killing it. So preserve the meaning, let the form move.' },
      { zh: '短视频对年轻人的影响是什么？', en: 'What effect do short videos have on young people?', a: 'They’re phenomenal at teaching quick skills and terrible at teaching patience. Twelve seconds is enough for a trick, not for an argument. My worry isn’t the content itself but the habit: after a year of scrolling, sitting with a book feels physically uncomfortable.' },
      { zh: '博物馆应该免费开放吗？', en: 'Should museums be free?', a: 'I’d say yes, because the cost of entry quietly decides who gets culture. A free museum turns an afternoon into an option rather than a purchase. That said, free entry needs public funding, otherwise the exhibitions get thinner. So free, but funded properly.' }
    ]
  }
];
