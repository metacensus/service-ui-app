import { useProps } from "@/hooks/useProps";
import Statements from "../components/Statements";

/** The topic's consensus statements and how their votes split. */
const StatementsAndQuestions = ({ topicId }: { topicId: string }) => <Statements topicId={topicId} propsQuery={useProps(topicId)} />;

export default StatementsAndQuestions;
