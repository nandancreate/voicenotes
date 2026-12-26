import mongoose, { Schema, Types, type Document } from 'mongoose';
import type { SubjectColor } from '@voicenotes/shared';

export interface SubjectDocument extends Document {
  userId: Types.ObjectId;
  name: string;
  color: SubjectColor;
  createdAt: Date;
  updatedAt: Date;
}

const SubjectSchema = new Schema<SubjectDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    color: {
      type: String,
      enum: ['coral', 'blue', 'lime'],
      default: 'blue',
      required: true,
    },
  },
  { timestamps: true },
);

// Name is unique per user, ignoring case (strength 2 = case-insensitive).
SubjectSchema.index(
  { userId: 1, name: 1 },
  {
    unique: true,
    collation: { locale: 'en', strength: 2 },
  },
);

export const SubjectModel =
  (mongoose.models.Subject as mongoose.Model<SubjectDocument> | undefined) ??
  mongoose.model<SubjectDocument>('Subject', SubjectSchema);
