import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/ThemeProvider";
import Home from "@/pages/Home";
import FictionToNonfiction from "@/pages/FictionToNonfiction";
import BookGenerator from "@/pages/BookGenerator";
import Workspace from "@/pages/Workspace";
import Diagnostic from "@/pages/Diagnostic";
import NotFound from "@/pages/not-found";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/fiction-to-nonfiction" component={FictionToNonfiction} />
      <Route path="/book" component={BookGenerator} />
      <Route path="/workspace" component={Workspace} />
      <Route path="/diagnostic" component={Diagnostic} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
