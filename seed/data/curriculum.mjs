// Programs, batches, subjects and the MBA semester-1 curriculum (modules × chapters).

export const PROGRAMS = [
  {
    code: 'MBA', name: 'Master of Business Administration (Online)', level: 'PG', duration_semesters: 4, total_credits: 96,
    fee_total: 160000, instalments: 4, per_sem_credits: 24,
    eligibility_criteria: { min_graduation_percent: 50, required_level: 'graduation', entrance: 'none', note: 'Any discipline; 45% for reserved categories' },
    description: 'A two-year online MBA covering management fundamentals, analytics and a capstone project, delivered through recorded lectures, live evening classes and mentored learning.',
    faculty: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'],
  },
  {
    code: 'MCA', name: 'Master of Computer Applications (Online)', level: 'PG', duration_semesters: 4, total_credits: 96,
    fee_total: 140000, instalments: 4, per_sem_credits: 24,
    eligibility_criteria: { min_graduation_percent: 50, required_level: 'graduation', required_subjects: ['Mathematics'], note: 'BCA / B.Sc. (CS/IT) or any graduate with Mathematics at 10+2 or graduation' },
    description: 'A two-year online MCA focused on software engineering, data structures, databases and cloud-native application development.',
    faculty: ['f4', 'f2', 'f3', 'f6', 'f1', 'f5'],
  },
  {
    code: 'BBA', name: 'Bachelor of Business Administration (Online)', level: 'UG', duration_semesters: 6, total_credits: 120,
    fee_total: 180000, instalments: 6, per_sem_credits: 20,
    eligibility_criteria: { min_percent: 45, required_level: '10+2', note: '10+2 in any stream from a recognised board' },
    description: 'A three-year online BBA that builds business literacy, communication and entrepreneurial skills with industry-aligned projects.',
    faculty: ['f5', 'f1', 'f2', 'f3', 'f4', 'f6'],
  },
];

// batches: label -> start date; Jan-2023 exists only for BBA (graduated cohort)
export const BATCHES = [
  { label: 'Jan-2026', start: '2026-01-15', status: 'running', programs: ['MBA', 'MCA', 'BBA'] },
  { label: 'Jul-2026', start: '2026-07-15', status: 'running', programs: ['MBA', 'MCA', 'BBA'] },
  { label: 'Jan-2023', start: '2023-01-15', end: '2025-12-31', status: 'completed', programs: ['BBA'] },
];

// semester windows by batch start month
export function semesterWindow(batchStart, semNo) {
  const y = Number(batchStart.slice(0, 4));
  const jan = batchStart.slice(5, 7) === '01';
  // semester i (1-based) alternates Jan..Jul / Jul..Jan
  const offset = semNo - 1;
  const startIsJan = jan ? offset % 2 === 0 : offset % 2 === 1;
  const year = y + Math.floor((offset + (jan ? 0 : 1)) / 2);
  if (startIsJan) return { start: `${year}-01-15`, end: `${year}-07-10`, exam_start: `${year}-06-22`, exam_end: `${year}-07-04` };
  return { start: `${year}-07-15`, end: `${year + 1}-01-10`, exam_start: `${year}-12-21`, exam_end: `${year + 1}-01-05` };
}

export const MBA_SUBJECTS = [
  {
    code: 'MBA101', name: 'Principles of Management', faculty: 'f1',
    description: 'Evolution of management thought, planning, organising, leading and controlling in modern organisations.',
    modules: [
      ['Foundations of Management', ['Introduction to Management', 'Evolution of Management Thought', 'Managerial Roles and Skills']],
      ['Planning and Decision Making', ['Nature of Planning', 'Strategic and Operational Plans', 'Decision Making Process']],
      ['Organising Leading and Controlling', ['Organisational Structure', 'Leadership and Motivation', 'Control Systems']],
    ],
    terms: ['span of control', 'unity of command', 'scientific management', 'MBO', 'contingency approach', 'delegation'],
  },
  {
    code: 'MBA102', name: 'Managerial Economics', faculty: 'f2',
    description: 'Application of economic theory to business decisions: demand, cost, pricing and market structures.',
    modules: [
      ['Demand Analysis', ['Scope of Managerial Economics', 'Demand and Elasticity', 'Demand Forecasting']],
      ['Production and Cost', ['Production Function', 'Cost Concepts', 'Economies of Scale']],
      ['Markets and Pricing', ['Perfect Competition', 'Monopoly and Oligopoly', 'Pricing Strategies']],
    ],
    terms: ['price elasticity', 'opportunity cost', 'marginal cost', 'law of diminishing returns', 'kinked demand curve', 'break-even'],
  },
  {
    code: 'MBA103', name: 'Financial Accounting', faculty: 'f3',
    description: 'Accounting principles, the accounting cycle, financial statements and their analysis.',
    modules: [
      ['Accounting Framework', ['Accounting Concepts and Conventions', 'Double Entry System', 'Journal and Ledger']],
      ['Financial Statements', ['Trial Balance', 'Profit and Loss Account', 'Balance Sheet']],
      ['Analysis and Interpretation', ['Ratio Analysis', 'Cash Flow Statement', 'Depreciation Accounting']],
    ],
    terms: ['accrual', 'matching principle', 'current ratio', 'straight line depreciation', 'going concern', 'working capital'],
  },
  {
    code: 'MBA104', name: 'Marketing Management', faculty: 'f4',
    description: 'Marketing concepts, consumer behaviour, segmentation, the marketing mix and digital marketing basics.',
    modules: [
      ['Marketing Fundamentals', ['Core Marketing Concepts', 'Marketing Environment', 'Consumer Behaviour']],
      ['STP and Product', ['Segmentation Targeting Positioning', 'Product Decisions', 'Product Life Cycle']],
      ['Price Place Promotion', ['Pricing Decisions', 'Distribution Channels', 'Integrated Marketing Communication']],
    ],
    terms: ['4 Ps', 'positioning', 'brand equity', 'market segmentation', 'skimming pricing', 'channel conflict'],
  },
  {
    code: 'MBA105', name: 'Business Statistics', faculty: 'f5',
    description: 'Descriptive statistics, probability, sampling and inference for managerial decision making.',
    modules: [
      ['Descriptive Statistics', ['Data and Measurement Scales', 'Measures of Central Tendency', 'Measures of Dispersion']],
      ['Probability and Distributions', ['Basic Probability', 'Binomial and Poisson Distributions', 'Normal Distribution']],
      ['Inference', ['Sampling and Estimation', 'Hypothesis Testing', 'Correlation and Regression']],
    ],
    terms: ['standard deviation', 'null hypothesis', 'p value', 'coefficient of variation', 'central limit theorem', 'regression line'],
  },
  {
    code: 'MBA106', name: 'Organisational Behaviour', faculty: 'f6',
    description: 'Individual, group and organisational processes: personality, perception, motivation, teams and culture.',
    modules: [
      ['Individual Behaviour', ['Introduction to OB', 'Personality and Perception', 'Attitudes and Job Satisfaction']],
      ['Motivation and Groups', ['Theories of Motivation', 'Group Dynamics', 'Teams and Conflict']],
      ['Organisational Processes', ['Organisational Culture', 'Power and Politics', 'Change Management']],
    ],
    terms: ['Maslow hierarchy', 'Hawthorne effect', 'groupthink', 'Big Five', 'Herzberg two factor', 'Kotter model'],
  },
];

// Minimal semester-1 subjects for MCA and BBA: 1 module / 2 chapters each
export const MCA_SUBJECTS = [
  { code: 'MCA101', name: 'Programming with Python', faculty: 'f4', modules: [['Python Basics', ['Syntax and Data Types', 'Functions and Modules']]] },
  { code: 'MCA102', name: 'Data Structures and Algorithms', faculty: 'f2', modules: [['Linear Structures', ['Arrays and Linked Lists', 'Stacks and Queues']]] },
  { code: 'MCA103', name: 'Database Management Systems', faculty: 'f3', modules: [['Relational Model', ['ER Modelling', 'SQL Fundamentals']]] },
  { code: 'MCA104', name: 'Computer Organisation', faculty: 'f6', modules: [['Digital Logic', ['Number Systems', 'Processor Architecture']]] },
  { code: 'MCA105', name: 'Discrete Mathematics', faculty: 'f1', modules: [['Logic and Sets', ['Propositional Logic', 'Relations and Functions']]] },
  { code: 'MCA106', name: 'Software Engineering', faculty: 'f5', modules: [['Process Models', ['SDLC and Agile', 'Requirements Engineering']]] },
];

export const BBA_SUBJECTS = [
  { code: 'BBA101', name: 'Business Organisation', faculty: 'f5', modules: [['Forms of Business', ['Sole Proprietorship and Partnership', 'Companies and Cooperatives']]] },
  { code: 'BBA102', name: 'Business Communication', faculty: 'f1', modules: [['Communication Skills', ['Written Communication', 'Presentations and Meetings']]] },
  { code: 'BBA103', name: 'Microeconomics', faculty: 'f2', modules: [['Markets', ['Demand and Supply', 'Consumer Equilibrium']]] },
  { code: 'BBA104', name: 'Principles of Accounting', faculty: 'f3', modules: [['Accounting Basics', ['Accounting Equation', 'Books of Original Entry']]] },
  { code: 'BBA105', name: 'Business Mathematics', faculty: 'f4', modules: [['Quantitative Basics', ['Ratios and Percentages', 'Simple and Compound Interest']]] },
  { code: 'BBA106', name: 'Computer Applications in Business', faculty: 'f6', modules: [['Office Tools', ['Spreadsheets for Business', 'Digital Collaboration Tools']]] },
];

export const VIDEO_PRIMARY = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
export const VIDEO_BACKUPS = ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'https://www.youtube.com/embed/ysz5S6PUM-U', 'https://www.youtube.com/embed/aqz-KE-bpKQ'];
export const SAMPLE_PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';

export function readingText(subject, topic) {
  return `${topic} is one of the building blocks of ${subject}. In this reading we define the idea precisely, trace where it came from and look at how managers in Indian and global organisations apply it day to day. Start by noting the vocabulary introduced in the video: each term will reappear in the quiz at the end of the chapter and in the term-end paper, so keep your journal updated as you go.\n\nThe second half of the reading works through a short case. Read it once for the story, then a second time with the framework from the lecture in hand, and write down the decision you would take and why. Compare your answer with the model discussion in the forum thread for this chapter, post one question or insight of your own, and only then attempt the chapter quiz. A score of 40% or more unlocks the next chapter.`;
}
