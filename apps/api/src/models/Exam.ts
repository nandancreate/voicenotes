import mongoose, { Schema, Types, type Document } from 'mongoose';

export interface ExamRemindersData {
  '7d': boolean;
  '3d': boolean;
  '1d': boolean;
  morning: boolean;
}

export interface ExamDocument extends Document {
  userId: Types.ObjectId;
  subjectId: Types.ObjectId;
  date: string;
  reminders?: ExamRemindersData;
  createdAt: Date;
  updatedAt: Date;
}

const ExamSchema = new Schema<ExamDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },
    date: {
      type: String,
      required: true,
    },
    reminders: {
      type: {
        '7d': { type: Boolean, default: true },
        '3d': { type: Boolean, default: true },
        '1d': { type: Boolean, default: true },
        morning: { type: Boolean, default: false },
      },
      default: () => ({ '7d': true, '3d': true, '1d': true, morning: false }),
      _id: false,
    },
  },
  { timestamps: true },
);

ExamSchema.index({ userId: 1, date: 1 });

export const ExamModel =
  (mongoose.models.Exam as mongoose.Model<ExamDocument> | undefined) ??
  mongoose.model<ExamDocument>('Exam', ExamSchema);
