import { PrismaClient, QuestionType, GameStatus, Visibility, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { toRuntimeQuestions } from '../src/services/quizMapper';
import { gradeAnswer, maxPointsFor, RuntimeQuestion, SubmittedAnswer } from '../src/utils/scoring';
import { buildReportPayload, ReportAnswer } from '../src/services/reportBuilder';

const prisma = new PrismaClient();

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SeedOption {
  text: string;
  correct?: boolean;
}
interface SeedQuestion {
  type: QuestionType;
  text: string;
  imageUrl?: string;
  timeLimit: number;
  points: number;
  explanation?: string;
  options?: SeedOption[];
  acceptedAnswers?: string[];
}
interface SeedQuiz {
  title: string;
  description: string;
  coverImage: string | null;
  category: string;
  theme: string;
  visibility: Visibility;
  published: boolean;
  playCount: number;
  language?: string;
  questions: SeedQuestion[];
  pool?: string[];
}

const Q = (text: string, options: (string | [string])[], extra: Partial<SeedQuestion> = {}): SeedQuestion => ({
  type: 'QUIZ',
  text,
  timeLimit: 20,
  points: 1000,
  options: options.map((o) => (Array.isArray(o) ? { text: o[0], correct: true } : { text: o })),
  ...extra,
});

const quizzes: SeedQuiz[] = [
  {
    title: 'Space Explorers',
    description: 'Blast off into the solar system. Test your knowledge of planets, stars and the amazing facts that make space so fascinating.',
    coverImage: '/covers/space.svg',
    category: 'Science',
    theme: 'purple',
    visibility: Visibility.PUBLIC,
    published: true,
    playCount: 184,
    pool: ['mars', 'jupiter', 'saturn', 'venus', 'moon', 'star', 'galaxy', 'earth', 'comet', 'neptune'],
    questions: [
      Q('Which planet is known as the Red Planet?', [['Mars'], 'Venus', 'Jupiter', 'Mercury'], {
        explanation: 'Mars looks red because its surface is covered in iron oxide, also known as rust.',
      }),
      {
        type: 'TRUE_FALSE',
        text: 'The Sun is a star.',
        timeLimit: 10,
        points: 1000,
        options: [{ text: 'True', correct: true }, { text: 'False' }],
        explanation: 'The Sun is a medium-sized star called a yellow dwarf. It is the closest star to Earth.',
      },
      Q('Which of these planets are gas giants? Select all that apply.', [['Jupiter'], ['Saturn'], 'Mars', 'Venus'], {
        type: 'QUIZ',
        timeLimit: 30,
        points: 2000,
        explanation: 'Jupiter and Saturn are gas giants. Mars and Venus are rocky planets.',
      }),
      {
        type: 'PUZZLE',
        text: 'Arrange these planets in order from the Sun.',
        timeLimit: 30,
        points: 1000,
        options: [{ text: 'Mercury', correct: true }, { text: 'Venus', correct: true }, { text: 'Earth', correct: true }, { text: 'Mars', correct: true }],
        explanation: 'The order is Mercury, Venus, Earth, Mars. Mercury is the closest planet to the Sun.',
      },
      {
        type: 'SHORT_ANSWER',
        text: 'Which planet is famous for its bright, wide ring system?',
        timeLimit: 20,
        points: 1000,
        acceptedAnswers: ['saturn'],
        explanation: 'Saturn has the largest and brightest ring system in our solar system.',
      },
      {
        type: 'SLIDE',
        text: 'Did you know? A day on Venus is longer than its year. Venus takes 243 Earth days to spin once, but only 225 Earth days to orbit the Sun.',
        imageUrl: '/covers/space.svg',
        timeLimit: 30,
        points: 0,
      },
    ],
  },
  {
    title: 'World Geography Challenge',
    description: 'From the Pacific Ocean to the streets of Tokyo. Explore the world with quizzes, polls and a live word cloud.',
    coverImage: '/covers/world.svg',
    category: 'Geography',
    theme: 'blue',
    visibility: Visibility.PUBLIC,
    published: true,
    playCount: 142,
    pool: ['japan', 'italy', 'brazil', 'canada', 'egypt', 'iceland', 'peru', 'norway', 'thailand', 'new zealand'],
    questions: [
      Q('What is the largest ocean on Earth?', [['Pacific Ocean'], 'Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'], {
        explanation: 'The Pacific Ocean covers more than 30 percent of the Earth surface and is larger than all land combined.',
      }),
      {
        type: 'POLL',
        text: 'Which continent would you most like to explore?',
        timeLimit: 20,
        points: 0,
        options: [{ text: 'Africa' }, { text: 'Asia' }, { text: 'Europe' }, { text: 'South America' }],
      },
      {
        type: 'TRUE_FALSE',
        text: 'Mount Everest is located in the Andes mountain range.',
        timeLimit: 10,
        points: 1000,
        options: [{ text: 'True' }, { text: 'False', correct: true }],
        explanation: 'Mount Everest is in the Himalayas, on the border between Nepal and China.',
      },
      {
        type: 'SHORT_ANSWER',
        text: 'What is the capital city of Japan?',
        timeLimit: 20,
        points: 1000,
        acceptedAnswers: ['tokyo'],
        explanation: 'Tokyo is the capital of Japan and one of the most populous cities in the world.',
      },
      {
        type: 'PUZZLE',
        text: 'Order these cities from north to south.',
        timeLimit: 30,
        points: 1000,
        options: [{ text: 'Reykjavik', correct: true }, { text: 'London', correct: true }, { text: 'Cairo', correct: true }, { text: 'Nairobi', correct: true }],
        explanation: 'Reykjavik is the northernmost capital in the world. Nairobi is just south of the equator.',
      },
      {
        type: 'WORD_CLOUD',
        text: 'Name one country you dream of visiting.',
        timeLimit: 30,
        points: 0,
      },
    ],
  },
  {
    title: 'Intro to Programming',
    description: 'A friendly first quiz about code. Learn key terms with a mix of questions, a poll and an open-ended reflection.',
    coverImage: '/covers/code.svg',
    category: 'Technology',
    theme: 'green',
    visibility: Visibility.PUBLIC,
    published: true,
    playCount: 97,
    pool: ['it repeats code', 'a block of code that runs again and again', 'code that repeats until a condition is met', 'a way to repeat steps', 'doing the same steps many times'],
    questions: [
      Q('What does HTML stand for?', [['HyperText Markup Language'], 'HighText Machine Language', 'Hyperlink Text Marking Language', 'Home Tool Markup Language'], {
        explanation: 'HTML means HyperText Markup Language. It describes the structure of web pages.',
      }),
      {
        type: 'TRUE_FALSE',
        text: 'A variable declared with const can be reassigned in JavaScript.',
        timeLimit: 10,
        points: 1000,
        options: [{ text: 'True' }, { text: 'False', correct: true }],
        explanation: 'A const binding cannot be reassigned. The value inside an object or array can still change.',
      },
      {
        type: 'SHORT_ANSWER',
        text: 'What keyword defines a reusable block of code in JavaScript?',
        timeLimit: 20,
        points: 1000,
        acceptedAnswers: ['function'],
        explanation: 'Use the function keyword (or an arrow function) to define reusable code.',
      },
      Q('Which of these are JavaScript data types? Select all that apply.', [['String'], ['Number'], ['Boolean'], 'Paragraph'], {
        type: 'QUIZ',
        timeLimit: 30,
        points: 2000,
        explanation: 'String, Number and Boolean are primitive types in JavaScript. Paragraph is not a data type.',
      }),
      {
        type: 'POLL',
        text: 'Which area of coding do you enjoy most?',
        timeLimit: 20,
        points: 0,
        options: [{ text: 'Web design' }, { text: 'Data and AI' }, { text: 'Game development' }, { text: 'Mobile apps' }],
      },
      {
        type: 'OPEN_ENDED',
        text: 'In one sentence, what is a loop?',
        timeLimit: 60,
        points: 0,
        explanation: 'A loop repeats a block of code until a condition is met or a set number of times.',
      },
    ],
  },
  {
    title: 'Animal Kingdom Quiz',
    description: 'Meet the fastest, largest and smartest animals on the planet. Great for classrooms and family game nights.',
    coverImage: '/covers/animals.svg',
    category: 'Nature',
    theme: 'orange',
    visibility: Visibility.PUBLIC,
    published: true,
    playCount: 76,
    pool: ['panda', 'tiger', 'dolphin', 'dog', 'cat', 'owl', 'penguin', 'koala', 'fox', 'whale'],
    questions: [
      Q('Which is the largest animal on Earth?', [['Blue whale'], 'African elephant', 'Giraffe', 'Great white shark'], {
        explanation: 'The blue whale is the largest animal known to have ever lived. Its heart alone can weigh as much as a small car.',
      }),
      {
        type: 'TRUE_FALSE',
        text: 'All birds can fly.',
        timeLimit: 10,
        points: 1000,
        options: [{ text: 'True' }, { text: 'False', correct: true }],
        explanation: 'Penguins, ostriches and kiwis are birds that cannot fly.',
      },
      {
        type: 'SHORT_ANSWER',
        text: 'What is the fastest land animal?',
        timeLimit: 20,
        points: 1000,
        acceptedAnswers: ['cheetah'],
        explanation: 'Cheetahs can reach speeds of about 100 to 120 kilometers per hour in short bursts.',
      },
      {
        type: 'PUZZLE',
        text: 'Order these animals from smallest to largest.',
        timeLimit: 30,
        points: 1000,
        options: [{ text: 'Mouse', correct: true }, { text: 'Cat', correct: true }, { text: 'Horse', correct: true }, { text: 'Elephant', correct: true }],
        explanation: 'From smallest to largest: mouse, cat, horse, elephant.',
      },
      {
        type: 'WORD_CLOUD',
        text: 'Name your favorite animal in one word.',
        timeLimit: 30,
        points: 0,
      },
      {
        type: 'SLIDE',
        text: 'Did you know? Octopuses have three hearts and blue blood. Two hearts pump blood to the gills, and the third pumps it to the rest of the body.',
        imageUrl: '/covers/animals.svg',
        timeLimit: 30,
        points: 0,
      },
    ],
  },
  {
    title: 'Brain Teasers and Riddles',
    description: 'Think outside the box. A playful mix of riddles, number puzzles and opinion questions to wake up your brain.',
    coverImage: '/covers/brain.svg',
    category: 'General',
    theme: 'pink',
    visibility: Visibility.PUBLIC,
    published: true,
    playCount: 63,
    pool: ['Why did the chicken cross the road?', 'What gets wetter as it dries? A towel.', 'I speak without a mouth. What am I? An echo.', 'What has to be broken before you can use it? An egg.', 'The more you take, the more you leave behind. Footsteps.'],
    questions: [
      Q('I have keys but no locks. I have space but no room. What am I?', [['A keyboard'], 'A map', 'A clock', 'A piano'], {
        explanation: 'A keyboard has keys and a space bar, but it has no locks and no rooms.',
      }),
      {
        type: 'SHORT_ANSWER',
        text: 'What has hands but cannot clap?',
        timeLimit: 20,
        points: 1000,
        acceptedAnswers: ['a clock', 'clock', 'the clock'],
        explanation: 'A clock has hands that point to the hours and minutes, but it cannot clap.',
      },
      {
        type: 'TRUE_FALSE',
        text: 'The number 0 is an even number.',
        timeLimit: 10,
        points: 1000,
        options: [{ text: 'True', correct: true }, { text: 'False' }],
        explanation: 'Zero is even because it can be divided by 2 with no remainder.',
      },
      {
        type: 'PUZZLE',
        text: 'Order these numbers from smallest to largest.',
        timeLimit: 30,
        points: 1000,
        options: [{ text: '0.25', correct: true }, { text: '0.4', correct: true }, { text: '0.75', correct: true }, { text: '1.2', correct: true }],
        explanation: 'From smallest to largest: 0.25, 0.4, 0.75, 1.2.',
      },
      {
        type: 'OPEN_ENDED',
        text: 'Share a riddle you like in one sentence.',
        timeLimit: 60,
        points: 0,
      },
      {
        type: 'POLL',
        text: 'How did you do on this quiz?',
        timeLimit: 20,
        points: 0,
        options: [{ text: 'Nailed it' }, { text: 'Pretty good' }, { text: 'Needed more time' }, { text: 'Total brain freeze' }],
      },
    ],
  },
  {
    title: 'My First Quizora Quiz',
    description: 'A private draft quiz. Edit it, add questions, then publish it to share with everyone.',
    coverImage: null,
    category: 'General',
    theme: 'teal',
    visibility: Visibility.PRIVATE,
    published: false,
    playCount: 0,
    questions: [
      Q('What is the capital of France?', [['Paris'], 'Rome', 'Madrid', 'Berlin'], {
        explanation: 'Paris is the capital and largest city of France.',
      }),
    ],
  },
];

function buildNestedQuestions(questions: SeedQuestion[]) {
  return questions.map((q, index) => {
    let options = q.options || [];
    if (q.type === 'TRUE_FALSE') {
      options = [
        { text: 'True', correct: options[0]?.correct ?? false },
        { text: 'False', correct: options[1]?.correct ?? false },
      ];
    }
    const isChoice = q.type === 'QUIZ' || q.type === 'TRUE_FALSE';
    return {
      order: index,
      type: q.type,
      text: q.text,
      imageUrl: q.imageUrl || null,
      timeLimit: q.timeLimit,
      points: q.type === 'POLL' || q.type === 'WORD_CLOUD' || q.type === 'OPEN_ENDED' || q.type === 'SLIDE' ? 0 : q.points,
      explanation: q.explanation || null,
      acceptedAnswers: q.type === 'SHORT_ANSWER' ? q.acceptedAnswers || [] : undefined,
      options: { create: options.map((o, i) => ({ text: o.text, isCorrect: isChoice ? !!o.correct : false, order: i })) },
    };
  });
}

const AVATARS = ['fox', 'owl', 'panda', 'cat', 'dog', 'lion', 'koala', 'penguin', 'frog', 'unicorn', 'robot', 'tiger'];
const PLAYER_SETS = [
  ['Liam', 'Sofia', 'Noah', 'Ava', 'Ethan', 'Mia', 'Lucas'],
  ['Zoe', 'Kai', 'Ivy', 'Leo', 'Nora', 'Owen'],
  ['Ruby', 'Milo', 'Isla', 'Finn', 'Cora', 'Jude', 'Ella', 'Rex'],
  ['Aria', 'Theo', 'Luna', 'Max', 'Iris'],
  ['Sam', 'Nina', 'Omar', 'Tara', 'Ben', 'Jade'],
  ['Hugo', 'Lena', 'Remy', 'Gia', 'Arlo'],
];

function makeAnswer(q: RuntimeQuestion, correct: boolean, rand: () => number, pool: string[]): SubmittedAnswer | null {
  if (q.type === 'SLIDE') return null;
  const optionIds = q.options.map((o) => o.id);
  if (q.type === 'POLL') {
    return rand() < 0.15 ? null : { selectedOptionIds: [optionIds[Math.floor(rand() * optionIds.length)]] };
  }
  if (q.type === 'QUIZ' || q.type === 'TRUE_FALSE') {
    const correctIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
    const wrongIds = q.options.filter((o) => !o.isCorrect).map((o) => o.id);
    if (correct) return { selectedOptionIds: correctIds };
    if (correctIds.length > 1 && rand() > 0.4) {
      return { selectedOptionIds: [...correctIds.slice(0, -1), wrongIds[0]] };
    }
    return { selectedOptionIds: [wrongIds.length ? wrongIds[Math.floor(rand() * wrongIds.length)] : correctIds[0]] };
  }
  if (q.type === 'PUZZLE') {
    const ordered = [...q.options].sort((a, b) => a.order - b.order).map((o) => o.id);
    if (correct) return { order: ordered };
    const shuffled = [...ordered];
    const i = Math.floor(rand() * (shuffled.length - 1));
    [shuffled[i], shuffled[i + 1]] = [shuffled[i + 1], shuffled[i]];
    return { order: shuffled };
  }
  if (q.type === 'SHORT_ANSWER') {
    if (correct) return { text: q.acceptedAnswers[Math.floor(rand() * Math.max(1, q.acceptedAnswers.length))] || '' };
    return rand() < 0.25 ? null : { text: 'not sure' };
  }
  if (q.type === 'WORD_CLOUD') {
    return rand() < 0.15 ? null : { text: pool[Math.floor(rand() * pool.length)] };
  }
  if (q.type === 'OPEN_ENDED') {
    return rand() < 0.2 ? null : { text: pool[Math.floor(rand() * pool.length)] };
  }
  return null;
}

async function seedFinishedSession(
  quizId: string,
  hostId: string,
  names: string[],
  pin: string,
  startedAt: Date,
  pool: string[],
  seedNumber: number,
  durationMin = 4,
) {
  const quiz = await prisma.quiz.findUniqueOrThrow({ where: { id: quizId }, include: { questions: { include: { options: { orderBy: { order: 'asc' } } } } } });
  const questions = toRuntimeQuestions(quiz);
  const rand = mulberry32(seedNumber);
  const finishedAt = new Date(startedAt.getTime() + durationMin * 60 * 1000);

  const session = await prisma.gameSession.create({
    data: {
      pin,
      quizId,
      hostId,
      status: GameStatus.FINISHED,
      currentQuestionIndex: questions.length - 1,
      startedAt,
      finishedAt,
      createdAt: startedAt,
    },
  });

  const answersByQuestion = new Map<string, Map<string, ReportAnswer>>();
  questions.forEach((q) => answersByQuestion.set(q.id, new Map()));

  const playerRows: { id: string; nickname: string; avatar: string; score: number }[] = [];
  let playerIndex = 0;
  for (const name of names) {
    const skill = 0.45 + rand() * 0.5;
    let score = 0;
    const player = await prisma.player.create({
      data: { sessionId: session.id, nickname: name, avatar: AVATARS[playerIndex % AVATARS.length], score: 0, connected: false, joinedAt: new Date(startedAt.getTime() - 60000 + playerIndex * 1500) },
    });
    for (const q of questions) {
      const attempt = rand() < 0.94; // some questions left unanswered
      if (!attempt) continue;
      const wantsCorrect = rand() < skill;
      const answer = makeAnswer(q, wantsCorrect, rand, pool);
      if (!answer) continue;
      const limitMs = q.timeLimit * 1000;
      const elapsed = Math.round(wantsCorrect ? 1200 + rand() * limitMs * 0.5 : 2500 + rand() * limitMs * 0.42);
      const graded = gradeAnswer(q, answer, Math.min(elapsed, limitMs - 200));
      score += graded.points;
      const stored = await prisma.playerAnswer.create({
        data: {
          playerId: player.id,
          sessionId: session.id,
          questionId: q.id,
          answer: answer as Prisma.InputJsonValue,
          isCorrect: graded.isCorrect,
          points: graded.points,
          timeTakenMs: Math.min(elapsed, limitMs - 200),
          createdAt: new Date(startedAt.getTime() + questions.indexOf(q) * 30000 + elapsed),
        },
      });
      answersByQuestion.get(q.id)!.set(player.id, {
        playerId: player.id,
        answer,
        isCorrect: stored.isCorrect,
        points: stored.points,
        timeTakenMs: stored.timeTakenMs,
      });
    }
    await prisma.player.update({ where: { id: player.id }, data: { score } });
    playerRows.push({ id: player.id, nickname: player.nickname, avatar: player.avatar, score });
    playerIndex++;
  }

  const payload = buildReportPayload({
    quiz: { id: quiz.id, title: quiz.title },
    session: { id: session.id, pin, startedAt: startedAt.getTime(), finishedAt: finishedAt.getTime() },
    questions,
    players: playerRows,
    answersByQuestion,
  });

  await prisma.quizReport.create({
    data: {
      sessionId: session.id,
      quizId,
      hostId,
      totalPlayers: payload.summary.totalPlayers,
      averageScore: payload.summary.averageScore,
      averageAccuracy: payload.summary.averageAccuracy,
      payload: payload as unknown as Prisma.InputJsonValue,
      createdAt: finishedAt,
    },
  });
  return session;
}

async function main() {
  console.log('[seed] Clearing previous demo data...');
  const emails = ['demo@quizora.app', 'alex@quizora.app'];
  await prisma.user.deleteMany({ where: { email: { in: emails } } });

  const passwordHash = await bcrypt.hash('demo1234', 10);
  const demo = await prisma.user.create({
    data: {
      name: 'Maya Chen',
      username: 'mayachen',
      email: 'demo@quizora.app',
      passwordHash,
      role: 'ADMIN',
      bio: 'Science teacher and quiz enthusiast. I love turning lessons into games.',
      preferences: { notifications: { gameResults: true, productUpdates: true, assignments: true } },
    },
  });
  const alex = await prisma.user.create({
    data: {
      name: 'Alex Rivera',
      username: 'alexrivera',
      email: 'alex@quizora.app',
      passwordHash,
      bio: 'Trivia host, animal lover and puzzle maker.',
      preferences: { notifications: { gameResults: true, productUpdates: false, assignments: true } },
    },
  });

  const owners = [demo, demo, demo, alex, alex, demo];
  const createdQuizzes: { id: string; title: string }[] = [];
  for (let i = 0; i < quizzes.length; i++) {
    const q = quizzes[i];
    const quiz = await prisma.quiz.create({
      data: {
        title: q.title,
        description: q.description,
        coverImage: q.coverImage,
        category: q.category,
        theme: q.theme,
        language: q.language || 'en',
        visibility: q.visibility,
        published: q.published,
        playCount: q.playCount,
        creatorId: owners[i].id,
        questions: { create: buildNestedQuestions(q.questions) },
      },
    });
    createdQuizzes.push({ id: quiz.id, title: quiz.title });
    console.log(`[seed] Created quiz "${quiz.title}" (${q.questions.length} questions)`);
  }

  const pools = [
    quizzes[0].pool!,
    quizzes[1].pool!,
    quizzes[2].pool!,
    quizzes[3].pool!,
    quizzes[4].pool!,
    ['paris', 'france', 'europe'],
  ];
  const day = 24 * 60 * 60 * 1000;
  const now = Date.now();
  const sessionPlan: { quiz: number; owner: typeof demo; names: string[]; pin: string; at: number; seed: number }[] = [
    { quiz: 0, owner: demo, names: PLAYER_SETS[0], pin: '482913', at: now - 11 * day, seed: 11 },
    { quiz: 0, owner: demo, names: PLAYER_SETS[1], pin: '715204', at: now - 3 * day, seed: 23 },
    { quiz: 1, owner: demo, names: PLAYER_SETS[2], pin: '936478', at: now - 6 * day, seed: 37 },
    { quiz: 2, owner: demo, names: PLAYER_SETS[3], pin: '250861', at: now - 1 * day, seed: 41 },
    { quiz: 3, owner: alex, names: PLAYER_SETS[4], pin: '604392', at: now - 4 * day, seed: 53 },
    { quiz: 4, owner: alex, names: PLAYER_SETS[5], pin: '819357', at: now - 2 * day, seed: 67 },
  ];
  for (const plan of sessionPlan) {
    const startedAt = new Date(plan.at);
    startedAt.setHours(10, 0, 0, 0);
    await seedFinishedSession(createdQuizzes[plan.quiz].id, plan.owner.id, plan.names, plan.pin, startedAt, pools[plan.quiz], plan.seed);
    console.log(`[seed] Created game session ${plan.pin} for "${createdQuizzes[plan.quiz].title}" with ${plan.names.length} players`);
  }

  // A sample open assignment for the demo user.
  await prisma.assignment.create({
    data: {
      code: 'SPACE2026',
      quizId: createdQuizzes[0].id,
      hostId: demo.id,
      deadline: new Date(now + 7 * day),
      timeLimitSec: 600,
    },
  });
  console.log('[seed] Created sample assignment SPACE2026');

  console.log('\n[seed] Done. Demo accounts:');
  console.log('  Host 1: demo@quizora.app / demo1234 (Maya Chen)');
  console.log('  Host 2: alex@quizora.app / demo1234 (Alex Rivera)');
  void crypto;
  void maxPointsFor;
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
