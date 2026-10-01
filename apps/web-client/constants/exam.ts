import { QuestionGroup } from "@/types/exam";

// Gốc URL file MinIO (bucket public-read). Dev: MinIO publish ở localhost:9000;
// prod (docker-compose.prod.yml) truyền NEXT_PUBLIC_MEDIA_URL = domain public lúc build.
export const MEDIA_BASE_URL = process.env.NEXT_PUBLIC_MEDIA_URL || "http://localhost:9000";

export const PART_DIRECTIONS: Record<string, { title: string; text: string; audioUrl?: string }> = {
  part_1: {
    title: "Part 1: Photographs",
    text: "Directions: For each question in this part, you will hear four statements about a picture in your test book. When you hear the statements, you must select the one statement that best describes what you see in the picture. Then find the number of the question on your answer sheet and mark your answer. The statements will not be printed in your test book and will be spoken only one time.",
    audioUrl: `${MEDIA_BASE_URL}/media/directions/directions_part1.mp3`,
  },
  part_2: {
    title: "Part 2: Question-Response",
    text: "Directions: You will hear a question or statement and three responses spoken in English. They will not be printed in your test book and will be spoken only one time. Select the best response to the question or statement.",
    audioUrl: `${MEDIA_BASE_URL}/media/directions/directions_part2.mp3`,
  },
  part_3: {
    title: "Part 3: Conversations",
    text: "Directions: You will hear some conversations between two or more people. You will be asked to answer three questions about what the speakers say in each conversation. Select the best response to each question and mark the letter (A), (B), (C), or (D) on your answer sheet. The conversations will not be printed in your test book and will be spoken only one time.",
    audioUrl: `${MEDIA_BASE_URL}/media/directions/directions_part3.mp3`,
  },
  part_4: {
    title: "Part 4: Short Talks",
    text: "Directions: You will hear some talks given by a single speaker. You will be asked to answer three questions about what the speaker says in each talk. Select the best response to each question and mark the letter (A), (B), (C), or (D) on your answer sheet. The talks will not be printed in your test book and will be spoken only one time.",
    audioUrl: `${MEDIA_BASE_URL}/media/directions/directions_part4.mp3`,
  },
  part_5: {
    title: "Part 5: Incomplete Sentences",
    text: "Directions: A word or phrase is missing in each of the sentences below. Four answer choices are given below each sentence. Select the best answer to complete the sentence. Then mark the letter (A), (B), (C), or (D) on your answer sheet.",
  },
  part_6: {
    title: "Part 6: Text Completion",
    text: "Directions: Read the texts that follow. A word, phrase, or sentence is missing in parts of each text. Four answer choices for each question are given below the text. Select the best answer to complete the text. Then mark the letter (A), (B), (C), or (D) on your answer sheet.",
  },
  part_7: {
    title: "Part 7: Reading Comprehension",
    text: "Directions: In this part you will read a selection of texts, such as magazine and newspaper articles, e-mails, and instant messages. Each text or set of texts is followed by several questions. Select the best answer for each question and mark the letter (A), (B), (C), or (D) on your answer sheet.",
  },
};

export const sampleGroups: QuestionGroup[] = Array.from({ length: 10 }).map((_, i) => {
  const isListening = i < 4;
  return {
    id: `00000000-0000-0000-0000-${i.toString().padStart(12, '0')}`,
    part: isListening ? "Part 3" : "Part 5",
    partCode: isListening ? "part_3" : "part_5",
    section: isListening ? "L" : "R",
    passageContent: isListening ? "Listen to the conversation." : "",
    topic: "Sample",
    questions: [
      {
        id: `10000000-0000-0000-0000-${(i * 2).toString().padStart(12, '0')}`,
        n: i * 2 + 1,
        content: isListening ? "What does the woman ask the man to do?" : "The company requires employees ______ reports.",
        options: [
          { id: "20000000-0000-0000-0000-000000000001", k: "A", t: "Option A" },
          { id: "20000000-0000-0000-0000-000000000002", k: "B", t: "Option B" },
          { id: "20000000-0000-0000-0000-000000000003", k: "C", t: "Option C" },
          { id: "20000000-0000-0000-0000-000000000004", k: "D", t: "Option D" },
        ],
        correct: "A",
      },
      {
        id: `10000000-0000-0000-0000-${(i * 2 + 1).toString().padStart(12, '0')}`,
        n: i * 2 + 2,
        content: isListening ? "Where does this conversation likely take place?" : "Mr. Smith is ______ for the new project.",
        options: [
          { id: "20000000-0000-0000-0000-000000000001", k: "A", t: "Option A" },
          { id: "20000000-0000-0000-0000-000000000002", k: "B", t: "Option B" },
          { id: "20000000-0000-0000-0000-000000000003", k: "C", t: "Option C" },
          { id: "20000000-0000-0000-0000-000000000004", k: "D", t: "Option D" },
        ],
        correct: "B",
      },
    ],
  };
});
