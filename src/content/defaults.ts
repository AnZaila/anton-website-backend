export const defaultProfile = {
  name: 'Anton',
  title: '把做过的项目、写过的帖子和正在看的作品放在一起。',
  bio: '这是我的个人主页。介绍、技术栈、帖子、项目、游戏、番剧和简历，都可以在管理页里改成我自己的。',
  location: '',
  email: '',
  github: 'https://github.com/AnZaila',
  avatarUrl: '',
  logoUrl: '',
};

export const defaultRoles = [
  { code: 'guest', name: '访客' },
  { code: 'admin', name: '管理员' },
];

export const defaultMenus = [
  { label: '主页', path: '/', icon: 'home', kind: 'menu', sortOrder: 1, visible: true },
  { label: '帖子', path: '/posts', icon: 'article', kind: 'menu', sortOrder: 2, visible: true },
  { label: '项目', path: '/projects', icon: 'work', kind: 'menu', sortOrder: 3, visible: true },
  { label: '游戏', path: '/games', icon: 'sports_esports', kind: 'menu', sortOrder: 4, visible: true },
  { label: '番剧', path: '/anime', icon: 'movie', kind: 'menu', sortOrder: 5, visible: true },
  { label: '简历', path: '/resume', icon: 'description', kind: 'menu', sortOrder: 6, visible: true },
  { label: '去过', path: '/places', icon: 'place', kind: 'menu', sortOrder: 7, visible: true },
  { label: '管理', path: '/manage', icon: 'admin_panel_settings', kind: 'directory', sortOrder: 8, visible: true },
];

export const defaultManageMenus = [
  { label: '菜单', path: '/manage/menus', icon: 'menu', kind: 'menu', sortOrder: 1, visible: true },
  { label: '资料', path: '/manage/profile', icon: 'person', kind: 'menu', sortOrder: 2, visible: true },
  { label: '技能', path: '/manage/skills', icon: 'code', kind: 'menu', sortOrder: 3, visible: true },
  { label: '帖子', path: '/manage/posts', icon: 'article', kind: 'menu', sortOrder: 4, visible: true },
  { label: '项目', path: '/manage/projects', icon: 'work', kind: 'menu', sortOrder: 5, visible: true },
  { label: '游戏', path: '/manage/games', icon: 'sports_esports', kind: 'menu', sortOrder: 6, visible: true },
  { label: '番剧', path: '/manage/anime', icon: 'movie', kind: 'menu', sortOrder: 7, visible: true },
  { label: '简历', path: '/manage/resume', icon: 'description', kind: 'menu', sortOrder: 8, visible: true },
  { label: '去过', path: '/manage/places', icon: 'place', kind: 'menu', sortOrder: 10, visible: true },
  { label: '跑马灯', path: '/manage/marquee', icon: 'view_carousel', kind: 'menu', sortOrder: 11, visible: true },
];

export const defaultSkills = [
  { name: 'TypeScript', category: '语言', level: 4, sortOrder: 1 },
  { name: 'JavaScript', category: '语言', level: 4, sortOrder: 2 },
  { name: 'HTML / CSS', category: '语言', level: 4, sortOrder: 3 },
  { name: 'React', category: '框架', level: 4, sortOrder: 1 },
  { name: 'Node.js', category: '框架', level: 3, sortOrder: 2 },
  { name: 'MySQL', category: '工具', level: 3, sortOrder: 1 },
  { name: 'Git', category: '工具', level: 3, sortOrder: 2 },
];

export const defaultPost = {
  title: '这个主页是我自己在维护',
  slug: 'welcome',
  summary: '介绍、帖子、项目和收藏都从管理页更新。',
  content: [
    '这个站点用来放我自己的东西：介绍、技术栈、帖子、项目、游戏、番剧，还有一份简历。',
    '',
    '简历可以上传 PDF，也可以直接在编辑器里写，两种可以同时留着。',
    '',
    '封面、说明和链接都在管理页维护。管理页需要密钥才能进入。',
  ].join('\n'),
  coverUrl: '',
  published: true,
};

export const defaultProject = {
  name: '个人网站',
  summary: '现在你正在看的这个站点。',
  description:
    '前端是 React，后端是 Express 和 MySQL。帖子、项目、游戏、番剧和简历都由我自己更新。',
  url: '',
  repoUrl: 'https://github.com/AnZaila/anton-website-frontend',
  tags: 'React, TypeScript, Node.js',
  coverUrl: '',
  featured: true,
  sortOrder: 0,
};

export const defaultResume = {
  content: [
    '# Anton',
    '',
    '前端开发。把这一段换成你的简介。',
    '',
    '## 经历',
    '',
    '在这里写下经历。',
    '',
    '## 项目',
    '',
    '在这里写下你想让人看到的项目。',
    '',
    '## 教育',
    '',
    '在这里写下教育经历。',
  ].join('\n'),
  pdfUrl: '',
  pdfName: '',
};
