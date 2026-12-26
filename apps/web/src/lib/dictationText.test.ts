import { describe, expect, it } from 'vitest';
import {
  appendDictatedText,
  collapseDoubledWords,
  formatSpokenCommands,
  processFinalText,
  stripFillers,
} from './dictationText';

describe('stripFillers', () => {
  it.each(['um', 'umm', 'uh', 'hmm', 'huh'])(
    'removes standalone "%s"',
    (filler) => {
      expect(stripFillers(`the ${filler} cpu schedules`)).toBe(
        'the cpu schedules',
      );
    },
  );

  it('removes fillers in any case, with their punctuation', () => {
    expect(stripFillers('Um, the CPU uh. It works hmm... really')).toBe(
      'the CPU. It works... really',
    );
    expect(stripFillers('well UMM then HUH')).toBe('well then');
  });

  it('removes a trailing filler', () => {
    expect(stripFillers('the note um')).toBe('the note');
  });

  it('never matches inside another word', () => {
    expect(stripFillers('the umbrella hums and the computer runs')).toBe(
      'the umbrella hums and the computer runs',
    );
    expect(stripFillers('humming loudly')).toBe('humming loudly');
  });

  it('keeps meaningful words like "like" and "so"', () => {
    expect(stripFillers('I like it so much')).toBe('I like it so much');
  });
});

describe('collapseDoubledWords', () => {
  it('collapses accidentally doubled words', () => {
    expect(collapseDoubledWords('the the cpu')).toBe('the cpu');
    expect(collapseDoubledWords('The the cpu')).toBe('The cpu');
    expect(collapseDoubledWords('a a b b c')).toBe('a b c');
  });

  it('collapses a tripled word to one', () => {
    expect(collapseDoubledWords('the the the cpu')).toBe('the cpu');
  });

  it('keeps meaningful repeats: "had had"', () => {
    expect(collapseDoubledWords('he had had lunch')).toBe('he had had lunch');
  });

  it('keeps distinct neighbouring words untouched', () => {
    expect(collapseDoubledWords('the cpu and the thread')).toBe(
      'the cpu and the thread',
    );
  });
});

describe('formatSpokenCommands', () => {
  it('turns "new line" into a newline', () => {
    expect(formatSpokenCommands('first line new line second line')).toBe(
      'first line\nsecond line',
    );
  });

  it('turns "new point" into a bullet line', () => {
    expect(formatSpokenCommands('intro new point one new point two')).toBe(
      'intro\n• one\n• two',
    );
  });

  it('is case-insensitive', () => {
    expect(formatSpokenCommands('A New Line B NEW POINT C')).toBe('A\nB\n• C');
  });
});

describe('processFinalText', () => {
  it('applies filler/doubled cleanup for English only', () => {
    expect(processFinalText('um the the cpu', 'en-IN')).toBe('the cpu');
    expect(processFinalText('um the the cpu', 'en-US')).toBe('the cpu');
  });

  it('leaves fillers and repeats alone for Hindi and Kannada', () => {
    expect(processFinalText('um the the cpu', 'hi-IN')).toBe('um the the cpu');
    expect(processFinalText('umm बात', 'kn-IN')).toBe('umm बात');
  });

  it('still formats spoken commands in non-English languages', () => {
    expect(processFinalText('पहला new line दूसरा', 'hi-IN')).toBe(
      'पहला\nदूसरा',
    );
  });

  it('combines all rules for a messy English segment', () => {
    expect(
      processFinalText('um so the the process, uh, new point it runs', 'en-IN'),
    ).toBe('so the process,\n• it runs');
  });
});

describe('appendDictatedText', () => {
  it('appends with a separating space', () => {
    expect(appendDictatedText('hello', 'world')).toBe('hello world');
  });

  it('does not add a space after a newline or at the start', () => {
    expect(appendDictatedText('hello\n', 'world')).toBe('hello\nworld');
    expect(appendDictatedText('', 'world')).toBe('world');
    expect(appendDictatedText('', '\n• item')).toBe('• item');
  });

  it('merges a leading bullet onto a trailing newline', () => {
    expect(appendDictatedText('hello\n', '\n• item')).toBe('hello\n• item');
    expect(appendDictatedText('hello', '\n• item')).toBe('hello\n• item');
  });
});
