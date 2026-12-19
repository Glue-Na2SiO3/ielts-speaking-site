/* 慢慢说 · 氛围与拓展内容（和 app.js 分开，方便单独维护）
 * SONG_DAILY：每日一听英文歌歌单（24 首）。只收录歌名 / 歌手 / 年份等事实信息 + 原创中文推荐语和常见表达，
 * 不摘录受版权保护的歌词原文；歌曲音频请通过「去搜这首歌」跳转到正版平台收听。 */

const SONG_DAILY = [
  {
    t: 'Count on Me', a: 'Bruno Mars', y: 2010, mood: '轻快', level: '入门', theme: '友情 · 陪伴 · Part 1 朋友',
    why: '旋律轻快温暖，歌词句子短、咬字清楚，很适合练「朋友」话题和连读节奏。',
    tip: '先完整听两遍抓旋律，再挑副歌跟读三遍；注意把 “count on” 连起来读，最后用 3 个表达各造一句关于朋友的答案。',
    phrases: [['count on someone', '依靠、信赖某人'], ['have someone\'s back', '在背后支持、力挺某人'], ['a shoulder to cry on', '可以倾诉心事的人']],
    search: 'Bruno Mars Count on Me',
  },
  {
    t: 'Lemon Tree', a: 'Fools Garden', y: 1995, mood: '悠闲', level: '入门', theme: '日常 · 心情 · 周末',
    why: '语速适中、故事感强，反复出现的日常场景很适合练现在进行时和「无聊 / 放松」类表达。',
    tip: '听的时候留意歌手在副歌前后的停顿；跟读时把每一句拆成「谁 + 在做什么 + 在哪」来模仿语调。',
    phrases: [['hang around', '闲逛、无所事事地待着'], ['take it easy', '放轻松、别着急'], ['wonder how', '想知道怎么会……']],
    search: 'Fools Garden Lemon Tree',
  },
  {
    t: 'Let It Be', a: 'The Beatles', y: 1970, mood: '治愈', level: '入门', theme: '心态 · 压力 · Part 3 情绪',
    why: '吐字慢而清晰，句间停顿明显，适合练断句和「顺其自然 / 抗压」类话题的语料。',
    tip: '试着在每句结尾往下压语调；记下 “let it go” 与 “at peace with” 两个说法，下次聊压力管理直接用。',
    phrases: [['let it go', '放下、别纠结'], ['at peace with', '对……坦然接受'], ['in the end', '最终、到头来']],
    search: 'The Beatles Let It Be',
  },
  {
    t: 'Yesterday Once More', a: 'Carpenters', y: 1973, mood: '怀旧', level: '入门', theme: '回忆 · 过去 · Part 2 难忘经历',
    why: '旋律舒缓、辅音清晰，叙事型的歌词非常适合练过去时讲故事的语感。',
    tip: '第一遍只听不看词，第二遍对照自己记住的短语；把 “look back on / the good old days” 写进下次的回忆类答案。',
    phrases: [['look back on', '回顾、回想'], ['the good old days', '过去的美好时光'], ['every now and then', '时不时、偶尔']],
    search: 'Carpenters Yesterday Once More',
  },
  {
    t: 'Perfect', a: 'Ed Sheeran', y: 2017, mood: '温柔', level: '入门', theme: '重要的人 · 回忆 · Part 2 人物',
    why: '语速偏慢、元音饱满，是练「重要的人 / 美好回忆」话题时很好的跟读素材。',
    tip: '注意 “perfect” 这类多音节词的轻重音；跟读时想象你在向朋友介绍一个重要的人，语气自然一点。',
    phrases: [['fall in love', '坠入爱河'], ['be meant for each other', '天生一对'], ['share memories', '分享回忆']],
    search: 'Ed Sheeran Perfect',
  },
  {
    t: 'Heal the World', a: 'Michael Jackson', y: 1991, mood: '温暖', level: '进阶', theme: '公益 · 环境 · Part 3 社会',
    why: '主题正向、咬字有力，适合积累「环保 / 志愿 / 社会责任」类 Part 3 高频表达。',
    tip: '跟读时注意长音和重读；把 “lend a hand / care for each other” 用在「个人能为社会做什么」的答案里。',
    phrases: [['make a better place', '让世界变得更好'], ['lend a hand', '伸出援手、帮忙'], ['care for each other', '互相关心']],
    search: 'Michael Jackson Heal the World',
  },
  {
    t: 'Yesterday', a: 'The Beatles', y: 1965, mood: '感伤', level: '入门', theme: '变化 · 过去 · 成长',
    why: '旋律简单、句子短，过去式反复出现，练「过去与现在的变化」再合适不过。',
    tip: '把歌词里的过去式动词挑出来读一遍（如 said、made、went），再完整跟唱一遍感受连读。',
    phrases: [['in trouble', '遇到麻烦'], ['make a mistake', '犯错'], ['look back', '回望、回顾']],
    search: 'The Beatles Yesterday',
  },
  {
    t: 'Take Me Home, Country Roads', a: 'John Denver', y: 1971, mood: '乡村', level: '入门', theme: '家乡 · 自然 · 旅行',
    why: '画面感很强，词汇朴素，适合「家乡 / 自然 / 想回去的地方」类话题。',
    tip: '跟读时想象车窗外掠过的风景；把 “far from home / natural scenery” 用进你的家乡介绍。',
    phrases: [['far from home', '远离家乡'], ['natural scenery', '自然风光'], ['hometown memories', '家乡的记忆']],
    search: 'John Denver Take Me Home Country Roads',
  },
  {
    t: 'Hey Jude', a: 'The Beatles', y: 1968, mood: '鼓舞', level: '进阶', theme: '鼓励 · 坚持 · 朋友',
    why: '前段慢速适合逐句跟读，后半段合唱能练语调和情绪递进，表达「安慰与鼓励」很有用。',
    tip: '先练前半段，再跟着副歌一起唱；记住 “hold on / better times ahead” 两个鼓励别人的说法。',
    phrases: [['hold on', '坚持住、挺住'], ['brave the storm', '勇敢面对困难'], ['better times ahead', '好日子在后头']],
    search: 'The Beatles Hey Jude',
  },
  {
    t: 'Photograph', a: 'Ed Sheeran', y: 2014, mood: '怀旧', level: '入门', theme: '照片 · 回忆 · 重要物品',
    why: '节奏舒缓、咬字清楚，是「一张照片 / 一件有纪念意义的物品」话题的绝佳配乐。',
    tip: '听的时候留意现在完成时和过去时的切换；把三个表达各造一句，放进你的物品类答案里。',
    phrases: [['look back on old photos', '翻看旧照片'], ['keep a memory alive', '让记忆延续'], ['grow old together', '一起慢慢变老']],
    search: 'Ed Sheeran Photograph',
  },
  {
    t: 'Fight Song', a: 'Rachel Platten', y: 2014, mood: '励志', level: '进阶', theme: '自信 · 挑战 · Part 3 成长',
    why: '鼓点清晰、情绪饱满，适合练重音与自信的语气，积累「面对挑战 / 证明自己」的表达。',
    tip: '跟读时把重音放在动词上，感受句子的“劲”；“prove them wrong / strength within” 可以用在成长类话题。',
    phrases: [['fight on', '继续拼搏'], ['prove them wrong', '证明他们看错了'], ['inner strength', '内心的力量']],
    search: 'Rachel Platten Fight Song',
  },
  {
    t: 'Someone Like You', a: 'Adele', y: 2011, mood: '深情', level: '进阶', theme: '情感 · 经历 · 过去',
    why: '英式发音、慢速叙事，适合练英音语感与「过去的情感经历」类叙述。',
    tip: '模仿她句尾微微下行的语调；把 “move on / bump into someone” 用进「一次偶遇」或「改变计划」的 Part 2。',
    phrases: [['bump into someone', '偶遇某人'], ['move on', '放下、向前看'], ['it\'s said that', '据说……']],
    search: 'Adele Someone Like You',
  },
  {
    t: 'Counting Stars', a: 'OneRepublic', y: 2013, mood: '励志', level: '进阶', theme: '梦想 · 现实 · 工作',
    why: '节奏明快，适合练节奏感与 “instead of” 的对比表达，聊「工作与生活平衡」时很有共鸣。',
    tip: '先跟着鼓点拍手再跟读，注意弱读的介词；把 “make a living / chase dreams” 用进 Part 3 职业话题。',
    phrases: [['make a living', '谋生、糊口'], ['take it slow', '慢慢来、别急'], ['chase dreams', '追逐梦想']],
    search: 'OneRepublic Counting Stars',
  },
  {
    t: 'Try Everything', a: 'Shakira', y: 2016, mood: '轻快', level: '入门', theme: '尝试新事物 · 成长',
    why: '来自电影《疯狂动物城》，节奏轻快、发音清晰，非常适合练「尝试新事物 / 不怕失败」。',
    tip: '跟着副歌一起唱，感受连续动词的节奏；把 “give it a try / never give up” 用在你的 Part 2 经历题里。',
    phrases: [['give it a try', '试一试'], ['keep on trying', '继续尝试'], ['never give up', '永不放弃']],
    search: 'Shakira Try Everything',
  },
  {
    t: 'What a Wonderful World', a: 'Louis Armstrong', y: 1967, mood: '治愈', level: '入门', theme: '自然 · 美景 · 感恩',
    why: '慢节奏 + 丰富的颜色与形容词，是练「自然 / 美景 / 感恩」话题语音语调的经典选择。',
    tip: '每句都很短，适合逐句跟读；把颜色词和 “look around / take a deep breath” 记进自然类答案。',
    phrases: [['look around', '环顾四周'], ['take a deep breath', '深呼吸'], ['a wonderful world', '美好的世界']],
    search: 'Louis Armstrong What a Wonderful World',
  },
  {
    t: 'A Million Dreams', a: 'The Greatest Showman Cast', y: 2017, mood: '梦幻', level: '进阶', theme: '梦想 · 未来计划',
    why: '旋律起伏大、情绪层层推进，适合练「未来计划 / 梦想」时的语调变化与强调。',
    tip: '注意高音句前的换气位置；把 “hold on to hope / build a future” 用进 Part 3 关于年轻人的问题。',
    phrases: [['chase after dreams', '追逐梦想'], ['build a future', '建设未来'], ['hold on to hope', '心怀希望']],
    search: 'The Greatest Showman A Million Dreams',
  },
  {
    t: 'See You Again', a: 'Wiz Khalifa ft. Charlie Puth', y: 2015, mood: '感伤', level: '进阶', theme: '朋友 · 告别 · 回忆',
    why: '副歌舒缓清晰、说唱部分节奏感强，适合练「朋友 / 告别 / 怀念」主题。',
    tip: '说唱部分不用逐词跟，先听节奏；副歌逐句模仿，“keep the memory / friendship lasts forever” 很实用。',
    phrases: [['keep the memory', '珍藏回忆'], ['long way from home', '远离家乡'], ['friendship lasts forever', '友谊长存']],
    search: 'Wiz Khalifa Charlie Puth See You Again',
  },
  {
    t: 'Love Story', a: 'Taylor Swift', y: 2008, mood: '浪漫', level: '入门', theme: '故事 · 经历 · Part 2 叙事',
    why: '叙事清楚的乡村流行，过去时故事线完整，适合练 Part 2「事件 / 经历」类的时间推进。',
    tip: '边听边在纸上写下发生顺序（first / then / finally），再试着用自己的话复述一遍。',
    phrases: [['fall for someone', '爱上某人'], ['sweep someone off their feet', '让某人一见倾心'], ['live happily ever after', '从此幸福地生活']],
    search: 'Taylor Swift Love Story',
  },
  {
    t: 'You Raise Me Up', a: 'Secret Garden / Josh Groban', y: 2002, mood: '大气', level: '进阶', theme: '感恩 · 激励 · 重要的人',
    why: '抒情大气、停顿明显，适合练长句气息与「感谢 / 被谁激励」类 Part 2 人物题。',
    tip: '先用慢速跟读前半段，注意长元音；把 “in times of need / give someone strength” 放进人物类答案。',
    phrases: [['raise someone up', '鼓舞、托举某人'], ['in times of need', '在需要帮助的时候'], ['give someone strength', '给某人力量']],
    search: 'Secret Garden Josh Groban You Raise Me Up',
  },
  {
    t: 'Imagine', a: 'John Lennon', y: 1971, mood: '理想', level: '入门', theme: '愿景 · 和平 · 未来',
    why: '语速慢、用词简单，适合练「对未来的想象 / 社会愿景」类 Part 3 观点表达。',
    tip: '每一句都是完整的画面，试着边听边在脑中“画”出来；把 “live in peace / share the world” 用进观点句。',
    phrases: [['imagine a world', '想象一个世界'], ['live in peace', '和平共处'], ['share the world', '共享这个世界']],
    search: 'John Lennon Imagine',
  },
  {
    t: 'Riptide', a: 'Vance Joy', y: 2013, mood: '轻快', level: '进阶', theme: '旅行 · 夏日 · 周末',
    why: '节奏跳跃、语调轻松，适合练连读与「周末 / 旅行 / 放松」类话题的随性语气。',
    tip: '先只听节奏感，再跟读短句；试着用 “hit the road / take a break” 讲一次说走就走的周末。',
    phrases: [['take a break', '休息一下'], ['hit the road', '上路出发'], ['let your hair down', '彻底放松一下']],
    search: 'Vance Joy Riptide',
  },
  {
    t: 'Shallow', a: 'Lady Gaga & Bradley Cooper', y: 2018, mood: '深情', level: '进阶', theme: '音乐 · 亲近的人 · 突破',
    why: '男女对唱层次丰富，情绪递进明显，适合练「重要的人 / 音乐 / 突破自己」类话题。',
    tip: '注意两位歌手的音色和语气差别，可以分别模仿一句；把 “dive in / long for” 用在表达渴望与投入时。',
    phrases: [['dive in', '全身心投入'], ['know no bounds', '没有界限、无限'], ['long for', '渴望、向往']],
    search: 'Lady Gaga Bradley Cooper Shallow',
  },
  {
    t: 'Big Big World', a: 'Emilia', y: 1998, mood: '怀旧', level: '入门', theme: '成长 · 独立 · 想念',
    why: '语速缓慢、词汇简单，是非常适合零基础开口跟读的一首；内容贴近「一个人在外 / 想家」。',
    tip: '一句一句暂停跟读，重点模仿长音和叹气式的语气；用 “feel small / far from home” 聊聊离开家的感受。',
    phrases: [['feel small', '感到渺小、不确定'], ['look outside', '看向窗外'], ['big big world', '大大的世界']],
    search: 'Emilia Big Big World',
  },
  {
    t: 'Auld Lang Syne', a: '传统跨年歌曲', y: 1788, mood: '温暖', level: '入门', theme: '节日 · 友谊 · 告别',
    why: '跨年时全世界都在唱的歌，句子短、重复多；聊「节日 / 老朋友 / 聚会」时能自然带出文化感。',
    tip: '搜索一个慢速演唱版本，跟着哼唱感受节奏；把 “raise a glass / old times” 用进节日或聚会类答案。',
    phrases: [['old times', '往日时光'], ['raise a glass', '举杯'], ['never forget', '永不忘记']],
    search: 'Auld Lang Syne',
  },
];

/* 话题词伙包：10 个口语高频话题 × 8 个地道搭配 / 常用句，每条 = [英文词伙或句式, 中文意思, 英文例句]
 * 句式与例句均为原创学习素材；在「口语要点 / 高分表达」页或菜单里打开「话题词伙」 */
const VOCAB_PACKS = [
  {
    id: "people", icon: "🧑‍🤝‍🧑", name: "人物 · 描述一个人", tag: "Part 1 / 2 / 3",
    items: [
      ["a people person", "善于交际、很会和人打交道的人", "My cousin is a real people person — she can chat with anyone at a party."],
      ["have a good sense of humour", "很有幽默感", "My roommate has a great sense of humour, so there is never a dull moment with him."],
      ["down-to-earth", "接地气、不摆架子", "Our new teacher is very down-to-earth and easy to talk to."],
      ["go out of one's way to help", "特意、不嫌麻烦地帮助别人", "My neighbour always goes out of her way to help when someone is in trouble."],
      ["someone you can count on", "靠得住的人", "When I need advice, he is the first person I call because he is someone I can count on."],
      ["a role model", "榜样", "My grandfather is a role model for me because he stayed calm through hard times."],
      ["hard-working and determined", "勤奋又有决心", "She is hard-working and determined, and she never gives up on a difficult task."],
      ["have a lot in common", "有很多共同点", "I get on well with my deskmate because we have a lot in common."]
    ]
  },
  {
    id: "places", icon: "🏙️", name: "地点 · 城市与角落", tag: "Part 1 / 2 / 3",
    items: [
      ["a bustling city centre", "熙熙攘攘的市中心", "The bustling city centre is always full of shoppers, office workers and tourists."],
      ["a quiet neighbourhood", "安静的街区", "I grew up in a quiet neighbourhood where everyone knew each other by name."],
      ["within walking distance", "步行就能到", "My flat is within walking distance of the library and a small supermarket."],
      ["a lively atmosphere", "热闹有活力的氛围", "The night market has such a lively atmosphere that you never want to leave."],
      ["be well connected", "交通便利、四通八达", "The town is well connected by train and bus, so getting around is easy."],
      ["a hidden gem", "宝藏小众地点", "That little tea house by the river is a real hidden gem — few tourists know about it."],
      ["give you a sense of history", "让人感受到历史感", "Walking along the ancient city wall gives you a real sense of history."],
      ["a place to unwind", "放松身心的地方", "For me, the park beside the lake is the perfect place to unwind after a busy week."]
    ]
  },
  {
    id: "daily", icon: "☕", name: "日常 · 习惯与作息", tag: "Part 1 / 2",
    items: [
      ["stick to a routine", "坚持一套作息", "I try to stick to a routine: breakfast at seven, study until noon, exercise in the evening."],
      ["get an early night", "早点睡", "When I feel tired, I get an early night and usually feel much better the next day."],
      ["catch up on sleep", "补觉", "I often catch up on sleep at the weekend by staying in bed until nine."],
      ["a creature of habit", "习惯成自然的人", "My father is a creature of habit — he has the same breakfast every single morning."],
      ["make the most of my time", "充分利用时间", "I use the bus ride to make the most of my time and review English words."],
      ["cut down on screen time", "减少看屏幕的时间", "Lately I have been trying to cut down on screen time before bed."],
      ["keep things simple", "把生活过得简单", "I like to keep things simple: a short to-do list and a quiet evening walk."],
      ["a good work-life balance", "良好的工作生活平衡", "Even as a student, I try to keep a good work-life balance."]
    ]
  },
  {
    id: "study", icon: "📚", name: "学习 · 工作与成长", tag: "Part 1 / 2 / 3",
    items: [
      ["keep up with my studies", "跟上学习进度", "I take notes in every class so that I can keep up with my studies during exam weeks."],
      ["hands-on experience", "实践经验", "An internship would give me hands-on experience that textbooks cannot offer."],
      ["think on my feet", "临场快速思考", "Group discussions taught me to think on my feet and defend my ideas politely."],
      ["get the hang of something", "掌握窍门、上手", "It took me a week to get the hang of writing essays in English."],
      ["meet a tight deadline", "赶在很紧的截止日期前完成", "Working in a team taught me how to stay calm and meet a tight deadline."],
      ["take on more responsibility", "承担更多责任", "After the internship, my manager let me take on more responsibility."],
      ["expand my horizons", "拓宽视野", "Studying abroad is a great way to expand my horizons and become more independent."],
      ["step out of my comfort zone", "走出舒适区", "Choosing the advanced course pushed me to step out of my comfort zone."]
    ]
  },
  {
    id: "tech", icon: "📱", name: "科技 · 网络与媒体", tag: "Part 1 / 2 / 3",
    items: [
      ["stay connected with", "与……保持联系", "Video calls help me stay connected with friends who live in other cities."],
      ["scroll through my feed", "刷动态", "I often scroll through my feed for a few minutes and then wonder where an hour went."],
      ["keep my data secure", "保护数据安全", "It is important to set strong passwords and keep my data secure online."],
      ["hold people's attention", "抓住人们的注意力", "Short videos are popular because they hold people's attention within seconds."],
      ["rely heavily on smartphones", "高度依赖手机", "Young people today rely heavily on smartphones for maps, payments and news."],
      ["filter out fake news", "过滤虚假新闻", "We need to check the source carefully and filter out fake news."],
      ["save time and energy", "节省时间和精力", "Online banking saves me a lot of time and energy every month."],
      ["face-to-face communication", "面对面交流", "No app can fully replace face-to-face communication when it comes to friendship."]
    ]
  },
  {
    id: "nature", icon: "🌿", name: "自然 · 环境与可持续", tag: "Part 2 / 3",
    items: [
      ["a breathtaking view", "令人惊叹的景色", "From the top of the hill, we enjoyed a breathtaking view over the whole valley."],
      ["get some fresh air", "呼吸新鲜空气", "I go for a walk by the river after dinner just to get some fresh air."],
      ["a green space in the city", "城市里的一片绿地", "Small parks are valuable because they offer a green space in the city."],
      ["raise environmental awareness", "提高环保意识", "Documentaries and school lessons both help raise environmental awareness."],
      ["cut down on plastic waste", "减少塑料垃圾", "Many cafés now offer discounts if you bring a cup to cut down on plastic waste."],
      ["rely on renewable energy", "依靠可再生能源", "More and more countries are choosing to rely on renewable energy such as wind and solar power."],
      ["protect the ecosystem", "保护生态系统", "Protecting the local wetland is important because a healthy ecosystem supports many birds."],
      ["take public transport", "乘坐公共交通", "If more people take public transport, air quality in the city will improve."]
    ]
  },
  {
    id: "travel", icon: "✈️", name: "旅行 · 假期与见闻", tag: "Part 1 / 2 / 3",
    items: [
      ["a once-in-a-lifetime trip", "一生难忘的旅行", "Seeing the sunrise on the mountain was a once-in-a-lifetime trip for me."],
      ["explore off the beaten track", "探索小众路线", "We hired a local guide to explore off the beaten track and visit small villages."],
      ["sample local food", "品尝当地美食", "The best part of travelling is sampling local food at a busy night market."],
      ["soak up the atmosphere", "沉浸在当地氛围里", "I loved sitting in a small café and soaking up the atmosphere of the old town."],
      ["get away from it all", "远离一切、彻底放松", "A short trip to the mountains helped me get away from it all for a few days."],
      ["travel on a tight budget", "穷游、预算很紧地旅行", "As students, we travelled on a tight budget and stayed in cheap guesthouses."],
      ["breathtaking scenery", "令人赞叹的风景", "The train ride along the coast offers breathtaking scenery at every turn."],
      ["broaden my perspective", "拓宽视野、增长见识", "Travelling to new places has broadened my perspective on how other people live."]
    ]
  },
  {
    id: "food", icon: "🥗", name: "食物 · 健康与生活方式", tag: "Part 1 / 2 / 3",
    items: [
      ["home-cooked food", "家常菜、自己做的饭", "I prefer home-cooked food because it is cheaper and I know exactly what goes into it."],
      ["a balanced diet", "均衡的饮食", "Eating a balanced diet with plenty of vegetables keeps me energetic all day."],
      ["have a sweet tooth", "爱吃甜食", "I have a sweet tooth, so I have to be careful not to eat too many desserts."],
      ["rich in vitamins", "富含维生素", "Fresh fruit and vegetables are rich in vitamins and fibre."],
      ["cut down on sugar", "少吃糖", "Since last year I have been cutting down on sugar and drinking more water."],
      ["high in calories", "热量很高", "Fried snacks are high in calories, so I only have them once in a while."],
      ["build up my strength", "增强体力", "Regular swimming has helped me build up my strength and sleep better."],
      ["a picky eater", "挑食的人", "I used to be a picky eater, but travelling made me more open to new dishes."]
    ]
  },
  {
    id: "feelings", icon: "💬", name: "情感 · 人际与沟通", tag: "Part 1 / 2 / 3",
    items: [
      ["get along with someone", "和某人相处融洽", "I get along with my flatmates because we respect each other's space."],
      ["have a heart-to-heart talk", "促膝谈心、坦诚交流", "After a long heart-to-heart talk, we finally understood each other's point of view."],
      ["see eye to eye", "看法一致", "My parents and I don't always see eye to eye, but we have learned to listen."],
      ["feel under pressure", "感到有压力", "Many students feel under pressure before exams, and talking to friends really helps."],
      ["cheer someone up", "让某人振作起来", "A funny video or a cup of tea is often enough to cheer me up."],
      ["put yourself in someone's shoes", "换位思考", "Before judging others, it is always wise to put yourself in their shoes."],
      ["build trust", "建立信任", "Sharing small secrets and keeping promises is how you build trust with a friend."],
      ["drift apart", "渐渐疏远", "Old classmates sometimes drift apart after graduation, but true friends stay in touch."]
    ]
  },
  {
    id: "society", icon: "🌏", name: "社会 · 文化与观点", tag: "Part 3",
    items: [
      ["raise public awareness", "提高公众意识", "Campaigns on social media can raise public awareness of mental health."],
      ["bridge the gap between", "弥合……之间的差距", "Free online courses can help bridge the gap between urban and rural students."],
      ["a sense of belonging", "归属感", "Community events give new residents a stronger sense of belonging."],
      ["pass down from generation to generation", "代代相传", "These paper-cutting skills have been passed down from generation to generation."],
      ["keep traditions alive", "让传统延续下去", "Festivals and family dinners are a simple way to keep traditions alive."],
      ["strike a balance between", "在……之间取得平衡", "Cities need to strike a balance between economic growth and environmental protection."],
      ["a hot topic of discussion", "热议话题", "Online education has become a hot topic of discussion among parents and teachers."],
      ["have both pros and cons", "有利也有弊", "Living alone has both pros and cons: you get freedom, but you may also feel lonely."]
    ]
  }
];
