import { pgTable, serial, varchar, text, timestamp, index } from "drizzle-orm/pg-core"
import { relations } from "drizzle-orm"
import { user } from "./auth"

export const userPageVisits = pgTable(
    "user_page_visits",
    {
        id: serial("id").primaryKey(),
        userId: varchar("user_id", { length: 255 })
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        sessionId: varchar("session_id", { length: 255 }),
        path: varchar("path", { length: 500 }).notNull(),
        pageTitle: varchar("page_title", { length: 255 }),
        ipAddress: varchar("ip_address", { length: 100 }),
        userAgent: text("user_agent"),
        visitedAt: timestamp("visited_at").defaultNow().notNull(),
    },
    (table) => [
        index("user_page_visits_visited_at_idx").on(table.visitedAt),
        index("user_page_visits_user_visited_idx").on(table.userId, table.visitedAt),
        index("user_page_visits_session_visited_idx").on(table.sessionId, table.visitedAt),
        index("user_page_visits_path_idx").on(table.path),
    ]
)

export const userPageVisitsRelations = relations(userPageVisits, ({ one }) => ({
    user: one(user, {
        fields: [userPageVisits.userId],
        references: [user.id],
    }),
}))
