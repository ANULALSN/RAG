import { useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";

import AppShell from "./components/layout/AppShell";
import { SubjectProvider } from "./context/SubjectContext";
import Chat from "./pages/Chat";
import ExamIntelligence from "./pages/ExamIntelligence";
import Home from "./pages/Home";
import KnowledgeBase from "./pages/KnowledgeBase";
import QuestionBank from "./pages/QuestionBank";
import QuestionPaper from "./pages/QuestionPaper";
import QuestionPapers from "./pages/QuestionPapers";
import Quiz from "./pages/Quiz";
import RepeatedQuestions from "./pages/RepeatedQuestions";
import Subject from "./pages/Subject";

function App() {
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "dark");
  }, []);

  return (
    <BrowserRouter>
      <SubjectProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/subjects/:subjectId/chat" element={<Chat />} />
            <Route
              path="/subjects/:subjectId/repeated-questions"
              element={<RepeatedQuestions />}
            />
            <Route
              path="/subjects/:subjectId/question-papers/:paperId"
              element={<QuestionPaper />}
            />
            <Route
              path="/subjects/:subjectId/question-papers"
              element={<QuestionPapers />}
            />
            <Route
              path="/subjects/:subjectId/question-bank"
              element={<QuestionBank />}
            />
            <Route
              path="/subjects/:subjectId/knowledge"
              element={<KnowledgeBase />}
            />
            <Route
              path="/subjects/:subjectId/exam-intelligence"
              element={<ExamIntelligence />}
            />
            <Route path="/subjects/:subjectId/quiz" element={<Quiz />} />
            <Route path="/subjects/:subjectId" element={<Subject />} />
          </Routes>
        </AppShell>
      </SubjectProvider>
    </BrowserRouter>
  );
}

export default App;
