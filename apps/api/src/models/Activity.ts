import mongoose, { Schema, Types, type Document } from 'mongoose';

export interface ActivityDocument extends Document {
  userId: Types.ObjectId;
  day: string;
  createdAt: Date;
  updatedAt: Date;
}

const ActivitySchema = new Schema<ActivityDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    day: {
      type: String,
      required: true,
    },
  },
  { timestamps: true },
);

ActivitySchema.index({ userId: 1, day: 1 }, { unique: true });

export const ActivityModel =
  (mongoose.models.Activity as mongoose.Model<ActivityDocument> | undefined) ??
  mongoose.model<ActivityDocument>('Activity', ActivitySchema);
