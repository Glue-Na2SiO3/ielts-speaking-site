// 示范答案生成器：给扩展题库的 Part 1 / Part 2 / Part 3 补上参考范文（离线生成、结果固定可复现）
// - Part 1 / Part 3：按题型模板 + 话题短语拼出 2–4 句答案
// - Part 2：按卡片素材（tools/p2_samples.mjs 里每条 4–5 个短句）套类别模板，约 100–120 词
// 用法：tools/build_bank.mjs 引入并调用，重新运行 node tools/build_bank.mjs 即可写回 web/data.js
import { P2_ITEMS, P2_FRAMES } from './p2_samples.mjs';

const pick = (arr, seed) => arr[((seed % arr.length) + arr.length) % arr.length];
const tidy = (s) => String(s).replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();

/* ---------------- Part 1：35 个题型各一段 ----------------
   {V}  第一人称动词短语（your 已换成 my）  {VY} 原样动词短语（对 you 说话时用）  {N} 话题名词短语 */
const P1_ANSWERS = [
  (d, seed) => `${pick(['Yes, I do', 'Definitely', 'Yeah, I do'], seed)} — I try to {V} whenever I get the chance, because it gives my week a bit of structure and usually puts me in a good mood.`,
  (d, seed) => `${pick(['A few times a week, I\'d say', 'Once or twice a week, usually', 'Pretty often, actually'], seed)}. I usually {V} when I have the time, and I'd like to do it more often if my schedule allowed.`,
  'Just a few days ago, actually. I remember it clearly because I managed to {V} without rushing for once, and it put me in a great mood for the rest of the day.',
  'Yes, quite a lot, though I didn\'t enjoy it as much back then. My parents often encouraged me to {V}, and looking back, I\'m really glad they did.',
  'Definitely. I\'d like to {V} more often once I have a better routine, because I always feel more organised and happier when I do.',
  'Mostly on my own, to be honest, though I\'m happy to {V} with friends when our schedules match. It\'s nice to have company, but I also enjoy the quiet.',
  'Pretty easy, yes. There are plenty of places nearby, and the people around are used to it, so I can {V} without any trouble at all.',
  'Quite a bit, actually — maybe a few hours a week. It takes up more of my time than I expected, but I don\'t mind at all because I find it genuinely interesting.',
  'What I like most is how simple and satisfying it is. It doesn\'t need much money or planning, and it always leaves me feeling a bit lighter afterwards.',
  'Honestly, the hardest part is keeping it up consistently. When I\'m busy or tired, it\'s the first thing I drop, and then I have to start all over again.',
  'Yes, I\'d say so. It helps me relax and keep a steady routine, and when I neglect it for too long, I really notice the difference in my mood.',
  'A lot, yes. When I was younger it was much simpler, but nowadays people have different habits and there are so many new ways to go about it.',
  'I\'d say so, especially among younger people. It\'s something people enjoy sharing with friends, and it comes up a lot in everyday conversation.',
  'Definitely. I\'ve already recommended it to a couple of friends, because it\'s easy to start and you can enjoy it at your own pace.',
  'I remember it quite well. My family introduced me to it when I was young, and although I was nervous at first, I ended up really enjoying it.',
  'Not many strict rules, really. In some places there are a few guidelines, but mostly it\'s left to personal choice, as long as you don\'t upset anyone else.',
  'A fair number, actually. Several of my classmates and a few relatives are really into it too, so it\'s easy to find someone to talk to about it.',
  'Not much, to be honest. I usually check my schedule the night before and make sure I have everything I need, and that\'s about it.',
  'Probably more, I hope. Once my life settles down a bit, I\'d like to make room for it, because it\'s something I genuinely enjoy.',
  'The park near the river is a great choice. It\'s quiet, easy to get to, and there\'s plenty of room to {VY} if you want to.',
  'Yes, that sounds fun. I\'d love to {V} somewhere different, because a change of scenery always makes the experience feel fresh and a bit more exciting.',
  'Not that often, but it comes up now and then. When we\'re relaxed and just chatting, it\'s a topic that seems to come up naturally.',
  'Most of them are positive about it, though a few are more relaxed. I think it depends on their personality and how much free time they have.',
  'Yes, they did. They never forced me, but they set a good example and gave me plenty of chances to {V} when I was growing up.',
  'Yes, definitely. It\'s much more visible these days, partly because of the internet and partly because people\'s lifestyles have changed so much.',
  'I\'d say the time I tried it with my closest friends. Nothing went exactly to plan, but we laughed so much that I still remember it clearly.',
  'Yes, I think so. Almost everyone has an opinion on it, so it\'s easy to keep a conversation going without anyone feeling put on the spot.',
  'For sure. Between studying and other commitments, I don\'t get to {V} as much as I\'d like, so extra time would definitely help.',
  'Yes, I do. Learning to {V} while young teaches children responsibility and confidence, and those habits tend to stay with them as they grow up.',
  'Yes, when we\'re all free. It\'s a nice way to spend time together, and it always gives us something to laugh about afterwards.',
  'Maybe one small thing: I\'d like to make it a more regular part of my week. Right now it depends too much on my mood and schedule.',
  'Some people do, yes. It\'s easy to get carried away, but I think as long as you\'re not borrowing money for it, it\'s fine to treat yourself.',
  'It started with a friend\'s recommendation, actually. She showed me how enjoyable it could be, and after trying it once, I was hooked.',
  'Outdoors, definitely — as long as the weather is decent. Fresh air makes the whole experience more pleasant, though indoors is fine on a rainy day.',
  'Yes, I\'d love to. There\'s a lot I still don\'t know about it, and I always enjoy picking up new ideas that I can put into practice.',
];

export function p1Answer(qi, d, seed) {
  const tpl = P1_ANSWERS[qi];
  if (!tpl) return '';
  const text = typeof tpl === 'function' ? tpl(d, seed) : tpl;
  return tidy(text.replace(/\{V\}/g, d.v).replace(/\{VY\}/g, d.vy).replace(/\{N\}/g, d.n));
}

/* ---------------- Part 3：35 个题型各一段（约 45–60 词，观点 + 原因 + 例子/让步） ---------------- */
const P3_ANSWERS = [
  'I think it matters mainly because it touches almost everyone\'s life. When people understand it and pay attention to it, they tend to make better decisions, and society as a whole becomes a little more efficient and fair.',
  'The biggest benefit is that it opens up more opportunities. It gives people access to information and choices they might not otherwise have, and it can save both time and money in the long run.',
  'One obvious risk is that it can widen the gap between different groups. Those with more money or knowledge benefit first, while others get left behind, which can create a lot of frustration.',
  'It has changed dramatically, mostly because of technology. What used to be slow, local and expensive is now faster, wider and much more accessible, although some people worry that something has been lost along the way.',
  'I expect it to become more digital and more personalised. At the same time, I hope there will be stronger rules to protect ordinary people, because otherwise the pace of change may be hard to manage.',
  'Yes, there is a clear gap. Young people usually see it as a normal part of life and adapt quickly, whereas older people often compare it with how things used to be and worry about the risks.',
  'In my view, schools should certainly encourage it, but not force it. If students meet it in a practical and interesting way, they are much more likely to develop good habits and keep them for life.',
  'Technology plays a huge role — it has made it faster, cheaper and more widespread. In many ways it is the driving force behind recent changes, but it also raises questions about privacy and fairness.',
  'It affects everyday life in small but steady ways. People plan their days around it, make choices because of it, and often don\'t even notice how much it shapes their routines.',
  'It\'s probably more visible in cities, where there are more resources and people, but I\'d argue it\'s just as important in the countryside, because rural areas often have fewer alternatives.',
  'Individuals can start by being more aware and making small, consistent choices. Sharing reliable information and supporting local initiatives also helps, because collective action tends to have a bigger effect.',
  'I think it will become more common, mainly because the forces behind it — technology, globalisation and changing lifestyles — are not going away. Whether that is entirely positive is another question.',
  'There are real differences, mostly because of culture and wealth. Some countries have invested in it for decades, while others are still catching up, so both the benefits and the problems look quite different.',
  'Economic factors play a decisive role. When people have more money and security, they tend to embrace it, but during hard times, cost becomes the first thing they worry about, and progress often slows down.',
  'In the long run, it will probably change how people work, learn and relate to one another. The effects are hard to predict exactly, but future generations will almost certainly take it for granted.',
  'It usually comes down to personal experience. People who have benefited from it, or seen its impact on their family, naturally care more, while those who feel distant from it tend to pay less attention.',
  'Yes, especially in areas like education and public services. Better funding would make it more equal, but I\'d also want the money to come with clear goals and accountability so it isn\'t wasted.',
  'Education can make a real difference by offering facts instead of stereotypes. When students discuss it openly and see real examples, they become more critical and less easily misled by what they read online.',
  'It requires both knowledge and patience. Being open-minded helps, but you also need the confidence to ask questions and think critically, rather than simply following what everyone else says.',
  'Not always. The media tends to focus on dramatic stories because they attract attention, so the picture is often simplified. Viewers need to compare several sources before forming a judgement.',
  'A common misunderstanding is that it only affects a small group of people. In reality, it is far more widespread than it looks, and many of its effects are indirect and take time to appear.',
  'It definitely shapes family life. It influences how much time relatives spend together and what they talk about, and it can either bring generations closer or create friction when their views differ.',
  'It\'s difficult but not impossible. The key is to set clear priorities and be realistic about time, because trying to do everything at once usually leaves you exhausted and achieves less.',
  'The main lesson is probably that change is unavoidable, so we should respond thoughtfully rather than resist it blindly. It also teaches us to weigh short-term convenience against long-term costs.',
  'It\'s discussed so widely because it is connected to almost everything — money, health, education and the future. People have strong opinions about it, and the media keeps bringing new stories to their attention.',
  'Cultural traditions have a strong influence in the background. What people consider normal or respectable shapes how they respond to it, so the same issue can look very different from one culture to another.',
  'The main ethical concern is fairness. There are questions about who benefits, who is left out and who is responsible when something goes wrong, and these are not easy to answer with simple rules.',
  'Globalisation makes it spread faster but also more unevenly. Ideas, products and habits travel quickly across borders, which brings people together, but it can also weaken local ways of doing things.',
  'Young people should learn how it actually works, not just whether it is good or bad. Understanding the basics helps them make informed choices and avoid being manipulated by people with their own interests.',
  'Yes, because more people, more technology and more choices all add layers. What used to be straightforward now involves trade-offs, and that makes it harder for ordinary people to know what the right decision is.',
  'Parents can start by talking about it in everyday situations rather than lecturing. Setting an example and being willing to answer awkward questions is usually far more effective than a serious talk once a year.',
  'The advantages are clear — more convenience, more choices and more opportunities. The disadvantages are that it can be expensive, unequal and difficult to control, so the challenge is to enjoy the benefits while limiting the damage.',
  'It changes the way people see what is normal. Once an idea or habit becomes common, it shifts people\'s expectations of themselves and others, often without them even realising it.',
  'It should be included, at least as part of a wider subject. You don\'t need a separate course, but young people should leave school knowing the basics and having had a chance to think about the issues.',
  'If nothing changes, the existing problems will probably just get worse. Pressure will build up until something has to give, and by then the solutions may be more painful and expensive than they would be now.',
];

const P3_OPENERS = ['To be honest, ', 'Generally speaking, ', 'In my view, ', 'From what I\'ve seen, ', 'I\'d say '];

export function p3Answer(qi, d, seed) {
  const base = P3_ANSWERS[qi];
  if (!base) return '';
  // 不同话题的开头稍微换一换，避免 160 个话题读起来一模一样
  const opener = pick(P3_OPENERS, seed + qi);
  const lowerFirst = (s) => (/^I(\b|')/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
  const first = opener + lowerFirst(base);
  return tidy(first.replace(/\{N\}/g, d.n));
}

/* ---------------- Part 2：按卡片素材套类别模板 ---------------- */
export function p2Answer(card) {
  const item = P2_ITEMS[card.id];
  const frame = P2_FRAMES[card.cat];
  if (!item || !frame) return '';
  let out = frame(item);
  item.forEach((slot, i) => { out = out.split('{' + i + '}').join(slot); });
  return tidy(out);
}
