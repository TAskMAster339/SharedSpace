export const categories = {
  bug: 'Ошибка',
  idea: 'Предложение',
  question: 'Вопрос',
  complaint: 'Жалоба',
  thanks: 'Благодарность',
  other: 'Другое',
};
export const statuses = {
  new: 'Новое',
  read: 'Прочитано',
  working: 'В работе',
  waiting: 'Ожидает уточнения',
  resolved: 'Решено',
  closed: 'Закрыто',
  spam: 'Спам',
};
export interface Ticket {
  id: number;
  name: string;
  username?: string;
  user_id?: string;
  email: string;
  category: keyof typeof categories;
  subject: string;
  message: string;
  created_at: string;
  receipt_sent: boolean;
  status: keyof typeof statuses;
  replies: {
    id: string;
    message: string;
    author: string;
    delivery: 'pending' | 'sent' | 'failed';
    created_at: string;
  }[];
}
export interface ReplyTemplate {
  id: number;
  title: string;
  message: string;
}
export interface Inbox {
  has_more: boolean;
  items: Ticket[];
  templates: ReplyTemplate[];
  unread: number;
}
