import mongoose, { Schema, Types, type Document } from 'mongoose';

export interface ExamDocument extends Document {
  userId: Types.ObjectId;
  subjectId: Types.ObjectId;
  date: string;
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
  },
  { timestamps: true },
);

ExamSchema.index({ userId: 1, date: 1 });

export const ExamModel =
  (mongoose.models.Exam as mongoose.Model<ExamDocument> | undefined) ??
  mongoose.model<ExamDocument>('Exam', ExamSchema);
