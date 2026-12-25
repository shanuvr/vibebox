import mongoose, { Schema, type Model } from "mongoose";
import type { OfficeStateDoc } from "@/lib/types";

const QueuedTrackSchema = new Schema(
  {
    trackId: { type: String, required: true },
    videoId: { type: String, required: true },
    title: { type: String, required: true },
    author: { type: String, required: true },
    thumbnail: { type: String, required: true },
    userId: { type: String, required: true },
    createdAt: { type: Number, required: true },
    removeVotes: { type: [String], default: [] },
  },
  { _id: false }
);

const NowPlayingSchema = new Schema(
  {
    trackId: { type: String, required: true },
    videoId: { type: String, required: true },
    title: { type: String, required: true },
    author: { type: String, required: true },
    thumbnail: { type: String, required: true },
    userId: { type: String, required: true },
    createdAt: { type: Number, required: true },
    playerState: {
      type: String,
      enum: ["loading", "playing", "paused"],
      required: true,
    },
    startedAt: { type: Number, default: null },
    elapsedBeforePauseSec: { type: Number, default: 0 },
    durationSec: { type: Number, default: null },
    isMuted: { type: Boolean, default: false },
    mutedBy: { type: String, default: null },
    volume: { type: Number, default: 75 },
    skipVotes: { type: [String], default: [] },
    volumeNudges: { type: Schema.Types.Mixed, default: {} },
    previousLastPlayedAt: { type: Number, default: 0 },
    isFallback: { type: Boolean, default: false },
  },
  { _id: false }
);

const ToastSchema = new Schema(
  {
    id: { type: String, required: true },
    message: { type: String, required: true },
    tone: { type: String, enum: ["info", "warning", "success"], required: true },
    createdAt: { type: Number, required: true },
  },
  { _id: false }
);

const OfficeStateSchema = new Schema<OfficeStateDoc>(
  {
    _id: { type: String, default: "office" },
    version: { type: Number, required: true, default: 1 },
    hostSeenAt: { type: Number, default: null },
    nowPlaying: { type: NowPlayingSchema, default: null },
    queue: { type: [QueuedTrackSchema], default: [] },
    lastPlayedAt: { type: Schema.Types.Mixed, default: {} },
    awayUsers: { type: [String], default: [] },
    userSeenAt: { type: Schema.Types.Mixed, default: {} },
    pinAttempts: { type: Schema.Types.Mixed, default: {} },
    lastToast: { type: ToastSchema, default: null },
    priorityTrackId: { type: String, default: null },
    fallbackEnabled: { type: Boolean, default: false },
    dailyStats: { type: Schema.Types.Mixed, default: { date: "", byUser: {} } },
    updatedAt: { type: Date, default: Date.now },
  },
  {
    collection: "state",
    versionKey: false,
    minimize: false,
  }
);

const existingModel = mongoose.models.OfficeState as
  | Model<OfficeStateDoc>
  | undefined;

// If HMR reloaded db.ts after a schema update, drop the stale cached model
// so Mongoose never silently strips new fields.
if (existingModel) {
  const queuePath = existingModel.schema.path("queue") as
    | { schema?: { path?: (name: string) => unknown } }
    | undefined;
  const nowPlayingPath = existingModel.schema.path("nowPlaying") as
    | { schema?: { path?: (name: string) => unknown } }
    | undefined;
  const isStale =
    !queuePath?.schema?.path?.("removeVotes") ||
    !nowPlayingPath?.schema?.path?.("isFallback") ||
    !nowPlayingPath?.schema?.path?.("volumeNudges") ||
    !nowPlayingPath?.schema?.path?.("mutedBy") ||
    !existingModel.schema.path("priorityTrackId") ||
    !existingModel.schema.path("fallbackEnabled") ||
    !existingModel.schema.path("dailyStats");
  if (isStale) {
    mongoose.deleteModel("OfficeState");
  }
}

export const OfficeStateModel: Model<OfficeStateDoc> =
  (mongoose.models.OfficeState as Model<OfficeStateDoc> | undefined) ??
  mongoose.model<OfficeStateDoc>("OfficeState", OfficeStateSchema);

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var __vibeboxMongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = globalThis.__vibeboxMongooseCache ?? {
  conn: null,
  promise: null,
};
globalThis.__vibeboxMongooseCache = cache;

export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn) {
    return cache.conn;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Add it to .env.local (see .env.example)."
    );
  }

  const dbName = process.env.MONGODB_DB || "vibebox";

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri, {
        dbName,
        bufferCommands: false,
        maxPoolSize: 5,
      })
      .catch((err) => {
        cache.promise = null;
        throw err;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
}

