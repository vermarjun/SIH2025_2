import {useRef, useEffect, useImperativeHandle, useState} from 'react';
import { ScrollArea } from '@/Components/ui/scroll-area';
import { Bot, AlertCircle, ChevronDown, ChevronUp, Copy, Info } from 'lucide-react';
import {
  messageActions,
  type Message
} from '@/State/Types';
import EmptyState from './EmptyState.rightsidebar';
import MessageBubble from './MessageBubble.rightsidebar';
import QuickPrompts from './QuickPrompts.rightsidebar';
import MessageInput from './MessageInput.rightsidebar';
import api from '@/api';
import { toast } from 'sonner';
import type { Project } from '@/State/Types';
import { useRefreshAssetStash } from "../RefreshContextProvider";

interface Props {
  currentProject?: Project;
  ref: any;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  isProcessing: boolean;
  setIsProcessing: React.Dispatch<React.SetStateAction<boolean>>;
  currentChatId: string | null;
  setCurrentChatId: React.Dispatch<React.SetStateAction<string | null>>;
}

// Helper function to format error messages
const formatErrorMessage = (error: any): string => {
  if (!error) return 'Unknown error occurred';
  
  // Handle rate limit errors specifically
  if (error?.response?.status === 429) {
    const errorData = error.response.data;
    if (errorData?.error?.message) {
      return errorData.error.message;
    }
  }
  
  // Handle other API errors with message
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  
  // Handle generic error messages
  if (error?.message) {
    return error.message;
  }
  
  return 'An unexpected error occurred';
};

// Helper function to extract error details for display
const getErrorDetails = (error: any) => {
  if (error?.response?.status === 429) {
    const errorData = error.response.data;
    const metadata = errorData?.error?.metadata;
    
    return {
      title: 'Rate Limit Exceeded',
      message: errorData?.error?.message || 'Too many requests',
      code: 429,
      details: metadata ? {
        limit: metadata.headers?.['X-RateLimit-Limit'],
        remaining: metadata.headers?.['X-RateLimit-Remaining'],
        reset: metadata.headers?.['X-RateLimit-Reset'] ? 
          new Date(parseInt(metadata.headers['X-RateLimit-Reset'])).toLocaleString() : null
      } : null,
      rawError: error // Store the original error for expanded view
    };
  }
  
  return {
    title: 'Request Failed',
    message: formatErrorMessage(error),
    code: error?.response?.status || 'Unknown',
    details: null,
    rawError: error
  };
};

// Generate Component
const GenerateComponent = ({
  currentProject,
  ref, 
  messages, 
  setMessages, 
  input, 
  setInput, 
  isProcessing, 
  setIsProcessing,
  currentChatId,
  setCurrentChatId
}: Props) => {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [hasShownContinuationWarning, setHasShownContinuationWarning] = useState(false);
   const { triggerRefresh } = useRefreshAssetStash();
  
  useImperativeHandle(ref, () => ({
    handleNewChat: () => {},
    handleExportChat,
    getMessageCount: () => messages.length
  }));
  
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    console.log("message recieved: ", messages);
  }, [messages]);
  
  // Check if we should show the continuation warning
  useEffect(() => {
    // Show warning after first assistant message (first complete conversation turn)
    if (messages.length >= 2 && !hasShownContinuationWarning) {
      const hasAssistantResponse = messages.some(msg => msg.role === 'assistant' && !msg.content.startsWith('error:'));
      if (hasAssistantResponse) {
        setHasShownContinuationWarning(true);
      }
    }
  }, [messages, hasShownContinuationWarning]);

  const handleSubmit = async () => {
    if (!input.trim() || isProcessing) return;
    
    const userMessage = messageActions.createMessage(input.trim(), 'user');
    setMessages((prev: Message[]) => [...prev, userMessage]);
    
    const userInput = input.trim();
    setInput('');
    setIsProcessing(true);
    
    try {
      const requestData = {
        projectId: currentProject?._id,
        prompt: userInput,
        ...(currentChatId && { chatId: currentChatId }) // Include chatId if continuing existing chat
      };
      const responseContent = await api.post(`/generatechat/`, requestData);
      
      if (responseContent.data.success) {
        triggerRefresh();
        console.log("refresh ho jana chahiye tha ab to")
        // Update current chat ID if it's a new chat
        if (!currentChatId && responseContent.data.data.chatId) {
          setCurrentChatId(responseContent.data.data.chatId);
        }
        // Create assistant message from the response
        const assistantMessage = messageActions.createMessage(
          responseContent.data.data.llmResponse, 
          'assistant',
          responseContent.data.data.asset // Include asset data in the message
        );
        
        setMessages((prev: Message[]) => [...prev, assistantMessage]);
      } else {
        toast.error(responseContent.data.message);
        throw new Error(responseContent.data.message);
      }
    } catch (error:any) {
      const errorDetails = getErrorDetails(error);
      
      const errorMessage = messageActions.createMessage(
        `error:${JSON.stringify(errorDetails)}`,
        'assistant'
      );
      setMessages((prev: Message[]) => [...prev, errorMessage]);
    } finally {
      setIsProcessing(false);
    }
  };
  
  const handleExportChat = () => {
    const chatData = {
      mode: 'generate',
      timestamp: new Date().toISOString(),
      messages: messages.map(msg => ({
        role: msg.role,
        content: msg.content,
        timestamp: msg.timestamp,
        asset: msg.assetId // Include asset in export
      })),
      chatId: currentChatId
    };
    
    const blob = new Blob([JSON.stringify(chatData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-chat-generate-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  
  const handleSaveToTemplates = (message: Message) => {
    console.log('Save to templates:', message.content);
  };
  
  const handlePromptSelect = (prompt: string) => {
    setInput(prompt);
  };
  
  const handleCopy = (_content: string) => {};
  
  const getPlaceholder = () => {
    return `Describe the animation you want..`
  };

  // Info message component for continuation warning
  const InfoMessageBubble = () => (
    <div className="w-full mb-3 last:mb-0">
      <div className="flex items-start gap-2.5 w-full">
        {/* <div className="w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 mt-0.5 transition-all duration-300 bg-gradient-to-br from-blue-500/20 to-cyan-500/20 border-blue-500/30"> */}
          <Info className="w-5 h-5 transition-colors duration-300 text-blue-400" />
        {/* </div> */}
        <div className="flex-1 min-w-0">
          <div className="bg-gradient-to-r from-blue-500/10 to-cyan-500/10 border border-blue-500/20 rounded-lg p-2 break-words w-full">
            <div className="flex items-center gap-1.5 mb-1.5 w-full">
              <h3 className="text-xs font-medium text-blue-300 truncate flex-1 min-w-0">Reminder</h3>
            </div>
            <p className="text-[10px] text-zinc-200 break-words w-full">
              Continuing this chat will edit this video. If you want to create new video, start a new chat instead.
            </p>
            <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-blue-500/20 w-full">
              <p className="text-[10px] text-zinc-500 truncate flex-1 min-w-0 mr-2">
                Info • {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
  
// In your GenerateComponent, replace the ErrorMessageBubble component with this:

// Custom error message component
const ErrorMessageBubble = ({ message }: { message: Message }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  
  try {
    const errorData = JSON.parse(message.content.replace('error:', ''));
    
    const handleCopyError = () => {
      const errorText = JSON.stringify(errorData.rawError || errorData, null, 2);
      navigator.clipboard.writeText(errorText);
      toast.success('Error details copied to clipboard');
    };
    
    return (
      <div className="w-full mb-3 last:mb-0">
        <div className="flex items-start gap-2.5 w-full">
          <div className="w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 mt-0.5 transition-all duration-300 bg-gradient-to-br from-red-500/20 to-orange-500/20 border-red-500/30">
            <AlertCircle className="w-3 h-3 transition-colors duration-300 text-red-400" />
          </div>
          <div className="flex-1 min-w-0"> {/* Remove any max-width constraints here */}
            <div className="bg-gradient-to-r from-red-500/10 to-orange-500/10 border border-red-500/20 rounded-lg p-2 break-words w-full">
              <div className="flex items-center gap-1.5 mb-1.5 w-full">
                <AlertCircle className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
                <h3 className="text-xs font-medium text-red-300 truncate flex-1 min-w-0">{errorData.title}</h3>
              </div>
              <p className={`text-xs text-zinc-200 mb-2 break-words w-full ${isExpanded ? '' : 'line-clamp-2'}`}>
                {errorData.message}
              </p>
              
              {errorData.details && (
                <div className="space-y-0.5 text-[10px] mb-2 break-words w-full">
                  {errorData.details.limit && (
                    <div className="flex justify-between text-zinc-400 w-full">
                      <span className="flex-shrink-0">Limit:</span>
                      <span className="text-zinc-300 truncate flex-1 min-w-0 text-left ml-2">{errorData.details.limit} requests</span>
                    </div>
                  )}
                  {errorData.details.remaining && (
                    <div className="flex justify-between text-zinc-400 w-full">
                      <span className="flex-shrink-0">Remaining:</span>
                      <span className="text-zinc-300 truncate flex-1 min-w-0 text-left ml-2">{errorData.details.remaining}</span>
                    </div>
                  )}
                  {errorData.details.reset && (
                    <div className="flex justify-between text-zinc-400 w-full">
                      <span className="flex-shrink-0">Resets:</span>
                      <span className="text-zinc-300 text-[9px] truncate flex-1 min-w-0 text-left ml-2">{errorData.details.reset}</span>
                    </div>
                  )}
                </div>
              )}
              
              {/* Expanded error details */}
              {isExpanded && errorData.rawError && (
                <div className="mt-2 pt-2 border-t border-red-500/20 break-words w-full">
                  <div className="flex items-center justify-between mb-1.5 w-full">
                    <span className="text-[10px] font-medium text-zinc-400 flex-shrink-0">Full Error Details:</span>
                    <button
                      onClick={handleCopyError}
                      className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors flex-shrink-0 ml-2"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  </div>
                  <pre className="text-[10px] text-zinc-300 bg-black/20 rounded p-1.5 max-h-32 overflow-x-auto overflow-y-auto whitespace-pre-wrap break-all w-full font-mono">
                    {JSON.stringify(errorData.rawError, null, 2)}
                  </pre>
                </div>
              )}
              
              <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-red-500/20 w-full">
                <p className="text-[10px] text-zinc-500 truncate flex-1 min-w-0 mr-2">
                  Error {errorData.code} • {new Date(message.timestamp).toLocaleTimeString()}
                </p>
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors flex-shrink-0"
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp className="w-3 h-3" />
                      Less
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3 h-3" />
                      More
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  } catch {
    // Fallback to regular message bubble if parsing fails
    return (
      <MessageBubble 
        message={message} 
        onCopy={handleCopy}
        onSave={handleSaveToTemplates}
        mode="generate"
      />
    );
  }
};
  return (
    <>
      {messages.length === 0 ? (
        <ScrollArea className="flex-1 overflow-y-auto">
          <EmptyState mode="generate" onPromptSelect={handlePromptSelect} />
          <QuickPrompts mode="generate" onPromptSelect={handlePromptSelect} />
        </ScrollArea>
      ) : (
        <ScrollArea className="flex-1 overflow-y-auto">
          <div className="p-3 space-y-3">
            {messages.map((message) => (
              <div key={message.id} className="break-words"> {/* Added break-words to container */}
                {message.content.startsWith('error:') && message.role === 'assistant' ? (
                  <ErrorMessageBubble message={message} />
                ) : (
                  <MessageBubble 
                    message={message} 
                    onCopy={handleCopy}
                    onSave={handleSaveToTemplates}
                    mode="generate"
                  />
                )}
              </div>
            ))}
            
            {/* Show continuation warning after first complete conversation */}
            {hasShownContinuationWarning && (
              <InfoMessageBubble />
            )}
            
            {isProcessing && (
              <div className="flex items-start gap-2.5 mb-3">
                <div className="w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 mt-0.5 transition-all duration-300 bg-gradient-to-br from-emerald-500/20 to-green-500/20 border-emerald-500/30">
                  <Bot className="w-3 h-3 transition-colors duration-300 text-emerald-400" />
                </div>
                <div className="flex-1 min-w-0"> {/* Added min-w-0 here too */}
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                    <div className="w-1.5 h-1.5 rounded-full animate-pulse transition-colors duration-300 bg-emerald-400"></div>
                    <div className="w-1.5 h-1.5 rounded-full animate-pulse delay-75 transition-colors duration-300 bg-emerald-400"></div>
                    <div className="w-1.5 h-1.5 rounded-full animate-pulse delay-150 transition-colors duration-300 bg-emerald-400"></div>
                    <span className="ml-1.5 text-[10px] truncate">Generating...</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>
      )}
      <MessageInput
        value={input}
        onChange={setInput}
        onSubmit={handleSubmit}
        disabled={isProcessing || !currentProject}
        placeholder={getPlaceholder()}
        mode="generate"
      />
    </>
  );
};

export default GenerateComponent;