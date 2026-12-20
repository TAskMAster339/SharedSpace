CREATE TABLE feedback (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid REFERENCES users(id) ON DELETE SET NULL,
 name text NOT NULL, email text NOT NULL, category text NOT NULL,
 subject text NOT NULL, message text NOT NULL,
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','read','working','waiting','resolved','closed','spam')),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz, resolved_at timestamptz,
 receipt_sent boolean NOT NULL DEFAULT false
);
CREATE INDEX feedback_status_idx ON feedback(status,id DESC);
CREATE INDEX feedback_email_idx ON feedback(lower(email),created_at);
CREATE TABLE feedback_replies (
 id uuid PRIMARY KEY,
 feedback_id bigint NOT NULL REFERENCES feedback(id),
 actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
 author text NOT NULL, message text NOT NULL,
 delivery text NOT NULL DEFAULT 'pending' CHECK(delivery IN ('pending','sent','failed')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_thread_idx ON feedback_replies(feedback_id,created_at);
CREATE TABLE feedback_templates (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 title text NOT NULL, message text NOT NULL
);
INSERT INTO feedback_templates(title,message) VALUES
('Благодарность','Спасибо за обратную связь! Ваше мнение помогает нам улучшать SharedSpace.'),
('Предложение принято','Спасибо за идею! Мы рассмотрим возможность её реализации.'),
('В работе','Мы воспроизвели ошибку и работаем над исправлением.'),
('Исправлено','Мы исправили ошибку. Попробуйте ещё раз и сообщите, если проблема осталась.'),
('Уточнение','Подскажите, пожалуйста, какие действия привели к ошибке и что появилось на экране?'),
('Известная проблема','Спасибо за сообщение. Мы уже знаем об этой проблеме и ищем решение.'),
('Отказ','Спасибо за предложение. Пока мы не планируем добавлять эту функцию.');
