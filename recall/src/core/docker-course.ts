export const dockerCourseId = 'docker-compose';
export const dockerCourseTitle = 'Docker за 3 дні';
export const dockerMinutes = 30;
export const dockerPorts = [4180, 4181, 4182] as const;
export const projectName = 'recall-booking-lab';
export const images = {
  node: 'node:22-bookworm-slim',
  postgres: 'postgres:17-alpine',
  starter: 'recall-booking-starter:1',
  student: 'recall-booking:local',
};

export const dockerDays = [
  {title: 'Запусти контейнер', focus: 'Образ, контейнер і порт', outcome: 'Відкрити готовий сервіс у браузері.'},
  {title: 'Збери свій образ', focus: 'Dockerfile і збірка', outcome: 'Побачити власну зміну в запущеному сервісі.'},
  {title: 'Під’єднай PostgreSQL', focus: 'Compose, мережа і том', outcome: 'Створити бронювання і знайти його в базі.'},
] as const;

export type DockerDay = 1 | 2 | 3;
export const isDockerDay = (value: unknown): value is DockerDay => value === 1 || value === 2 || value === 3;
export const dockerUrl = (day: DockerDay) => 'http://127.0.0.1:' + dockerPorts[day - 1];

export interface DockerCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface DockerReport {
  history?: import('./check-history').CheckHistory;
  passed: boolean;
  checks: DockerCheck[];
  checkedAt: string;
}

export interface DockerProgress {
  version: 1;
  distro: string | null;
  directory: string | null;
  booking: string;
  day: DockerDay | null;
  completed: Partial<Record<DockerDay, string>>;
  reports: Partial<Record<DockerDay, DockerReport>>;
  prepared: boolean;
}

export interface DockerCourseAPI {
  progress(): Promise<DockerProgress>;
  distros(): Promise<string[]>;
  prepare(distro: string): Promise<DockerProgress>;
  select(day: DockerDay | null): Promise<DockerProgress>;
  check(day: DockerDay): Promise<DockerProgress>;
  openSite(day: DockerDay): Promise<void>;
}
