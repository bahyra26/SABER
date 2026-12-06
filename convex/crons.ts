import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "expire overdue SABER listings",
  { minutes: 30 },
  internal.maintenance.expireOverdueListings,
);

crons.interval(
  "sweep overdue unpaid and ready orders",
  { minutes: 15 },
  internal.maintenance.sweepOverdueOrders,
);

crons.daily(
  "cleanup expired auth sessions",
  { hourUTC: 19, minuteUTC: 0 }, // 02:00 WIB
  internal.maintenance.cleanupExpiredSessions,
);

export default crons;
