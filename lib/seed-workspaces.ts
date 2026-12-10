import type { InkStroke, Workspace } from './types';

function makeSunSketch(cx: number, cy: number): InkStroke[] {
  const circlePts: [number, number, number][] = [];
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * Math.PI * 2.08;
    const r = 17 + Math.sin(i * 1.7) * 1.1;
    circlePts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.5]);
  }
  const strokes: InkStroke[] = [
    {
      id: 'seed_sun_ring',
      points: circlePts,
      color: 'blue',
      size: 2.4,
      createdAt: 1735000001000,
    },
  ];
  for (let r = 0; r < 8; r++) {
    const angle = (r / 8) * Math.PI * 2 + 0.15;
    strokes.push({
      id: `seed_sun_ray_${r}`,
      points: [
        [cx + Math.cos(angle) * 21, cy + Math.sin(angle) * 21, 0.45],
        [cx + Math.cos(angle) * 28, cy + Math.sin(angle) * 28, 0.3],
      ],
      color: 'blue',
      size: 2,
      createdAt: 1735000001100 + r,
    });
  }
  return strokes;
}

function makeMountainSketch(x: number, y: number): InkStroke[] {
  return [
    {
      id: 'seed_peak_outline',
      points: [
        [x, y + 66, 0.45],
        [x + 42, y + 18, 0.55],
        [x + 64, y, 0.6],
        [x + 98, y + 36, 0.5],
        [x + 132, y + 72, 0.45],
      ],
      color: 'charcoal',
      size: 2.5,
      createdAt: 1735000002000,
    },
    {
      id: 'seed_peak_ridge',
      points: [
        [x + 64, y + 2, 0.5],
        [x + 58, y + 32, 0.45],
        [x + 76, y + 68, 0.4],
      ],
      color: 'charcoal',
      size: 1.9,
      createdAt: 1735000002100,
    },
    {
      id: 'seed_peak_base',
      points: [
        [x - 4, y + 67, 0.4],
        [x + 62, y + 69, 0.45],
        [x + 136, y + 72, 0.38],
      ],
      color: 'graphite',
      size: 1.8,
      createdAt: 1735000002200,
    },
  ];
}

export function createSeedWorkspaces(): Workspace[] {
  const baseTime = 1765000000000;

  const morningDesk: Workspace = {
    id: 'ws_morning_desk',
    title: 'Morning Desk — Life & Craft',
    subtitle: 'Bilingual notebook sheet · Arabic & English thoughts',
    createdAt: baseTime - 86400000 * 2,
    updatedAt: baseTime - 3600000,
    paperTexture: 'blank',
    camera: { x: 75, y: 36, zoom: 0.94 },
    thoughts: [
      {
        id: 'th_basics_ar',
        x: 240,
        y: 96,
        text: 'الأساسيات قبل التفاصيل',
        style: 'underlined',
        inkColor: 'blue',
        rotation: -1.1,
        createdAt: baseTime - 80000000,
        updatedAt: baseTime - 80000000,
        revisions: [{ text: 'الأساسيات قبل التفاصيل', timestamp: baseTime - 80000000 }],
      },
      {
        id: 'th_gym',
        x: 640,
        y: 88,
        text: 'gym & movement',
        style: 'circled',
        inkColor: 'blue',
        rotation: 1.4,
        createdAt: baseTime - 79000000,
        updatedAt: baseTime - 79000000,
        revisions: [{ text: 'gym & movement', timestamp: baseTime - 79000000 }],
      },
      {
        id: 'th_english',
        x: 650,
        y: 340,
        text: 'English fluency',
        style: 'circled',
        inkColor: 'charcoal',
        rotation: -1.5,
        createdAt: baseTime - 78000000,
        updatedAt: baseTime - 78000000,
        revisions: [{ text: 'English fluency', timestamp: baseTime - 78000000 }],
      },
      {
        id: 'th_write_ar',
        x: 215,
        y: 270,
        text: 'أكتب كل يوم بدون فلترة — الفكرة تتضح على الورق',
        style: 'margin',
        inkColor: 'charcoal',
        rotation: -0.7,
        createdAt: baseTime - 77000000,
        updatedAt: baseTime - 77000000,
        revisions: [
          {
            text: 'أكتب كل يوم بدون فلترة — الفكرة تتضح على الورق',
            timestamp: baseTime - 77000000,
          },
        ],
      },
      {
        id: 'th_first_ar',
        x: 985,
        y: 176,
        text: 'أول خطوة',
        style: 'circled',
        inkColor: 'sienna',
        rotation: 1.6,
        createdAt: baseTime - 76000000,
        updatedAt: baseTime - 76000000,
        revisions: [{ text: 'أول خطوة', timestamp: baseTime - 76000000 }],
      },
      {
        id: 'th_glad_later',
        x: 100,
        y: 446,
        text: 'I will be glad later that I showed up today, even for 20 minutes.',
        style: 'plain',
        inkColor: 'blue',
        rotation: -0.5,
        createdAt: baseTime - 75000000,
        updatedAt: baseTime - 75000000,
        revisions: [
          {
            text: 'I will be glad later that I showed up today, even for 20 minutes.',
            timestamp: baseTime - 75000000,
          },
        ],
      },
      {
        id: 'th_question_effort',
        x: 520,
        y: 526,
        text: 'What would this week look like if I protected 90 quiet minutes every morning?',
        style: 'question',
        inkColor: 'charcoal',
        createdAt: baseTime - 74000000,
        updatedAt: baseTime - 74000000,
        revisions: [
          {
            text: 'What would this week look like if I protected 90 quiet minutes every morning?',
            timestamp: baseTime - 74000000,
          },
        ],
      },
      {
        id: 'th_focus_ar',
        x: 925,
        y: 442,
        text: 'التركيز على حاجة واحدة لحد ما تخلص فعلاً',
        style: 'underlined',
        inkColor: 'forest',
        rotation: 0.7,
        createdAt: baseTime - 73000000,
        updatedAt: baseTime - 73000000,
        revisions: [
          {
            text: 'التركيز على حاجة واحدة لحد ما تخلص فعلاً',
            timestamp: baseTime - 73000000,
          },
        ],
      },
    ],
    connections: [
      {
        id: 'conn_basics_gym',
        sourceId: 'th_basics_ar',
        targetId: 'th_gym',
        label: 'daily anchor',
        explanation: 'Physical energy underpins every other habit on the page.',
        relationshipType: 'dependency',
        status: 'confirmed',
        inkColor: 'blue',
        createdAt: baseTime - 72000000,
      },
      {
        id: 'conn_write_english',
        sourceId: 'th_write_ar',
        targetId: 'th_english',
        label: 'thinking out loud',
        explanation: 'Unfiltered daily writing accelerates fluency and clarity.',
        relationshipType: 'semantic',
        status: 'confirmed',
        inkColor: 'charcoal',
        createdAt: baseTime - 71000000,
      },
      {
        id: 'conn_glad_question',
        sourceId: 'th_glad_later',
        targetId: 'th_question_effort',
        label: 'compounds over time',
        relationshipType: 'opportunity',
        status: 'confirmed',
        inkColor: 'blue',
        createdAt: baseTime - 70000000,
      },
      {
        id: 'conn_first_focus',
        sourceId: 'th_first_ar',
        targetId: 'th_focus_ar',
        label: 'مقاومة التشتت',
        explanation: 'Choosing the single first step prevents spreading energy too thin.',
        relationshipType: 'dependency',
        status: 'confirmed',
        inkColor: 'sienna',
        createdAt: baseTime - 69000000,
      },
    ],
    strokes: [...makeSunSketch(152, 165), ...makeMountainSketch(105, 575)],
    groups: [
      {
        id: 'grp_morning_ritual',
        label: 'Morning Rituals',
        thoughtIds: ['th_basics_ar', 'th_gym', 'th_write_ar'],
        inkColor: 'graphite',
        createdAt: baseTime - 68000000,
      },
    ],
    activity: [
      {
        id: 'act_seed_1',
        timestamp: baseTime - 69000000,
        kind: 'connection_added',
        summary: 'Connected أول خطوة → التركيز على حاجة واحدة',
      },
      {
        id: 'act_seed_2',
        timestamp: baseTime - 74000000,
        kind: 'thought_created',
        summary: 'Wrote "What would this week look like if I protected 90 quiet minutes…"',
      },
      {
        id: 'act_seed_3',
        timestamp: baseTime - 80000000,
        kind: 'thought_created',
        summary: 'Started sheet with الأساسيات قبل التفاصيل',
      },
    ],
    chatHistory: [],
  };

  const quietTools: Workspace = {
    id: 'ws_quiet_tools',
    title: 'Quiet Software & Spatial Memory',
    subtitle: 'Product design notes & architecture fragments',
    createdAt: baseTime - 86400000 * 5,
    updatedAt: baseTime - 86400000,
    paperTexture: 'dots',
    camera: { x: 100, y: 70, zoom: 0.96 },
    thoughts: [
      {
        id: 'qt_title',
        x: 160,
        y: 100,
        text: 'Tools for thought should feel like paper, not a spreadsheet.',
        style: 'heading',
        inkColor: 'charcoal',
        createdAt: baseTime - 400000000,
        updatedAt: baseTime - 400000000,
        revisions: [
          {
            text: 'Tools for thought should feel like paper, not a spreadsheet.',
            timestamp: baseTime - 400000000,
          },
        ],
      },
      {
        id: 'qt_spatial',
        x: 200,
        y: 265,
        text: 'Spatial memory: you remember where you wrote a sentence on the page long after you forget which folder it lived in.',
        style: 'plain',
        inkColor: 'blue',
        createdAt: baseTime - 390000000,
        updatedAt: baseTime - 390000000,
        revisions: [
          {
            text: 'Spatial memory: you remember where you wrote a sentence on the page long after you forget which folder it lived in.',
            timestamp: baseTime - 390000000,
          },
        ],
      },
      {
        id: 'qt_no_rearrange',
        x: 640,
        y: 220,
        text: 'Never auto-rearrange the user’s canvas',
        style: 'circled',
        inkColor: 'sienna',
        rotation: -1.2,
        createdAt: baseTime - 380000000,
        updatedAt: baseTime - 380000000,
        revisions: [
          {
            text: 'Never auto-rearrange the user’s canvas',
            timestamp: baseTime - 380000000,
          },
        ],
      },
      {
        id: 'qt_ai_partner',
        x: 590,
        y: 410,
        text: 'AI should whisper in the margin — propose connections, challenge weak assumptions, wait for consent.',
        style: 'margin',
        inkColor: 'forest',
        rotation: 0.9,
        createdAt: baseTime - 370000000,
        updatedAt: baseTime - 370000000,
        revisions: [
          {
            text: 'AI should whisper in the margin — propose connections, challenge weak assumptions, wait for consent.',
            timestamp: baseTime - 370000000,
          },
        ],
      },
      {
        id: 'qt_question_ritual',
        x: 190,
        y: 455,
        text: 'How do daily writing habits shape long-term clarity across separate notebooks?',
        style: 'question',
        inkColor: 'charcoal',
        createdAt: baseTime - 360000000,
        updatedAt: baseTime - 360000000,
        revisions: [
          {
            text: 'How do daily writing habits shape long-term clarity across separate notebooks?',
            timestamp: baseTime - 360000000,
          },
        ],
      },
    ],
    connections: [
      {
        id: 'qt_c1',
        sourceId: 'qt_spatial',
        targetId: 'qt_no_rearrange',
        label: 'therefore',
        explanation: 'Moving a note breaks the spatial anchor the author built in memory.',
        relationshipType: 'dependency',
        status: 'confirmed',
        inkColor: 'sienna',
        createdAt: baseTime - 350000000,
      },
      {
        id: 'qt_c2',
        sourceId: 'qt_title',
        targetId: 'qt_ai_partner',
        label: 'calm collaboration',
        relationshipType: 'semantic',
        status: 'confirmed',
        inkColor: 'blue',
        createdAt: baseTime - 340000000,
      },
    ],
    strokes: [],
    groups: [],
    activity: [
      {
        id: 'act_qt_1',
        timestamp: baseTime - 340000000,
        kind: 'connection_added',
        summary: 'Connected spatial memory → never auto-rearrange',
      },
    ],
    chatHistory: [],
  };

  return [morningDesk, quietTools];
}
