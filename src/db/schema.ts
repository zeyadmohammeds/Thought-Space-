import { relations } from 'drizzle-orm';
import {
  bigint,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaces = pgTable(
  'workspaces',
  {
    id: serial('id').primaryKey(),
    workspaceKey: text('workspace_key').notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    subtitle: text('subtitle'),
    paperTexture: text('paper_texture').notNull().default('blank'),
    cameraJson: jsonb('camera_json').notNull(),
    thoughtsJson: jsonb('thoughts_json').notNull(),
    connectionsJson: jsonb('connections_json').notNull(),
    strokesJson: jsonb('strokes_json').notNull(),
    groupsJson: jsonb('groups_json').notNull(),
    historyJson: jsonb('history_json').notNull(),
    chatHistoryJson: jsonb('chat_history_json').notNull(),
    thoughtCount: integer('thought_count').notNull().default(0),
    connectionCount: integer('connection_count').notNull().default(0),
    createdAtMs: bigint('created_at_ms', { mode: 'number' }).notNull(),
    updatedAtMs: bigint('updated_at_ms', { mode: 'number' }).notNull(),
  },
  (table) => [
    uniqueIndex('workspaces_user_key_idx').on(table.userId, table.workspaceKey),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  workspaces: many(workspaces),
}));

export const workspacesRelations = relations(workspaces, ({ one }) => ({
  owner: one(users, {
    fields: [workspaces.userId],
    references: [users.id],
  }),
}));
