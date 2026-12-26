import mongoose, { Schema, Types, type Document } from 'mongoose';

export interface NoteDocument extends Document {
  userId: Types.ObjectId;
  subjectId?: Types.ObjectId;
  title: string;
  body: string;
  shareToken?: string;
  createdAt: Date;
  updatedAt: Date;
}

const NoteSchema = new Schema<NoteDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    subjectId: {
      type: Schema.Types.ObjectId,
      ref: 'Subject',
    },
    body: {
      type: String,
      default: '',
    },
    shareToken: {
      type: String,
      unique: true,
      sparse: true,
    },
  },
  { timestamps: true },
);

NoteSchema.index({ userId: 1, updatedAt: -1 });

export const NoteModel =
  (mongoose.models.Note as mongoose.Model<NoteDocument> | undefined) ??
  mongoose.model<NoteDocument>('Note', NoteSchema);
