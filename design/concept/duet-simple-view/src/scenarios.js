// Every everyday situation: how kaizen does it today, how the new view does it, and the scene that shows it.
// tag: same | short (fewer steps) | new | full (stays in the Full view)
const SC=[
["New: brought over from Full",[
 ["findings","Pick which findings to fix","same",["Review tab, tick the findings, Fix selected"],["Open the task, Review: tick some or Select all","Fix 2 selected, or Fix all. The result comes back with them closed"]],
 ["changes","See every changed line","same",["Source control tab"],["Open the task, Changes: press a file","Edit opens it in the Editor, Discard has Undo"]],
 ["pr","Pull request and merge","same",["Source control tab, Create PR, Merge PR"],["After you approve: check the commit message, Commit & push","Then Create PR or Draft PR, and Merge PR asks once"]],
 ["backlog","What a run left undone","same",["Backlog tab"],["Open the task, Left to do","Make task puts it in To do, with Undo"]],
 ["runnotes","Notes for the agent","same",["Notes tab"],["Open the task, Notes at the bottom"]],
 ["taskmenu","Edit, delete or abandon a task","same",["The … on its card"],["The … at the top right of the task","Undo stays for 6 seconds"]],
 ["options","Pick the agent, account, Lite or Full, Yolo","same",["The Run form"],["More beside Start now, or beside Add a task","It starts from your defaults. Make default saves your choice"]],
 ["worktree","Work in its own worktree","new",["New workspace in the add menu, then its own row"],["+ beside Sessions, Work in: project folder, a worktree or a new one","The session shows its branch under its name"]],
 ["clone","Clone a project from Git","short",["Add project, Clone from URL"],["+ beside Projects: paste the Git URL in the same box"]],
 ["nohome","A session without a project","same",["The Home window"],["+ beside Sessions, Project: No project","It is in the same list as the others"]],
 ["find","Find and replace, rename, compare","same",["The Editor's tools"],["The … in the Editor, or Ctrl F","New, rename and delete a file, compare, vim keys on a computer"]],
 ["computers","Memory, storage and killing a terminal","short",["Resources in the footer"],["Press the computer's name at the bottom of the menu","Kill asks once"]],
 ["notes","The project's notes","short",["Book icon at the bottom of a workspace's right strip"],["The three dots, Notes"]],
 ["split","Two sessions side by side","same",["Split right or down, or drag a tab"],["Drag a tab onto any edge of a pane, or press Split right or Split down","Drag tabs to reorder them, or drop one on another to join them. Computer only"],"desktop"],
 ["board","The board","same",["The Board page"],["The three dots, Board","Press a card and its task opens beside it. Computer only"],"desktop"]]],
["Give kaizen work",[
 ["askq","Ask a question","same",["Ask in Home's chat, it answers"],["The same: it answers in the chat","No task and no plan"]],
 ["daily","Ask for a change","short",["The chat first asks: a kaizen run, or handle it here?","You pick, then it starts"],["It just does it and shows you a picture of the result","Open shows the real page, with Undo and Commit & push under it","Press the files line to see what changed. No plan, no task"]],
 ["newtask","Ask for something big or risky","short",["The chat asks: a kaizen run, or handle it here?","Then lite or full, which agent, which project"],["Payments, logins, moving data, a redesign: you get a plan to approve first","\"Just do it\" skips the plan, \"plan first\" always gives one"]],
 ["explore","Not sure about an idea yet","short",["Tick Explore first on the task, or run /kaizen explore"],["Ask \"should we…?\" or say \"explore\"","It asks a little, then shows what it found: Explore more, or Make a plan"]],
 ["unsure","When it is not clear what you want","short",["It asks this for every change"],["It asks only then: Plan first, or Do it now"]],
 ["voice","Say it instead of typing","same",["Press the mic, or say Hey Kaizen","It sends after 3 quiet seconds"],["The same mic, the same Hey Kaizen","You see the count before it sends, and can cancel"]],
 ["first","Attach a file or picture","same",["Paperclip, paste or drop in the chat"],["The + in the message box"]],
 ["icebox","Keep an idea for later","same",["Icebox in the side menu","Turn it into a task when you are ready"],["Icebox is behind the … at the top of the menu","Make task or Dismiss, with Undo"]],
 ["schedule","Repeat it every week","short",["Settings, Automations, fill in the form"],["Say \"every Monday, …\" in the chat","Open it to run now or pause"]]]],
["Decide",[
 ["plan","Approve a plan","short",["Open the task or its workspace","Read the Plan, press Approve"],["The plan comes to you with Approve plan","5 seconds to undo"]],
 ["changed","Change a plan or a result (Revise)","short",["Open the task, press Ask for changes or Revise","Write the reason"],["Press Revise and type in the same box","The new plan comes back in the chat"]],
 ["question","Answer an agent's question","short",["A task shows the answers to press","A run asks inside its terminal"],["The answers are buttons under the question"]],
 ["askterm","An agent asks permission in a terminal","short",["The tile pulses amber","Open that terminal and type the answer"],["Its session gets a dot and says Needs input","Press Yes or No under the terminal"]]]],
["See the work",[
 ["task","Watch it work","same",["Open the workspace, read the stage bar and the agent's terminal"],["Open the task: each step ticks off","See the agent opens its terminal"]],
 ["result","Talk about one task","same",["Reply on the task's page"],["One message box: it normally goes to kaizen","Press Message about this task, and the box says To and the task's name. Press × to go back"]],
 ["stop","Stop it, then continue","same",["Stop on the task page, Resume later"],["Stop on the task, then Continue","A task you stopped does not nag you"]],
 ["result","See the result when it is done","short",["The workspace opens its Preview or Browser tab","The Review tab has the findings"],["A picture of the page, what changed and the tests, in one place","Approve or Revise right under it"]],
 ["preview","Open the real page","short",["+ in the workspace, Browser, or Run app","On the phone kaizen shares the page over your tailnet"],["Press Open on the picture","It opens beside the task, so you approve while looking at it","On the phone it opens full screen, with Approve under it"]],
 ["point","Point at what is wrong","same",["Annotate in the Browser tab: pick an element, text, several parts or an area, then Send to agent"],["Comment, then the same four ways to pick, and Send","It is the same annotator. The less used tools are behind the …","New: it works on the phone too"]],
 ["done","Save it to GitHub","short",["Source control tab, then Commit & push"],["Commit & push appears once you approve","Nothing is pushed by itself, as today","Then Create PR, when it has its own worktree"]],
 ["failed","An agent stops or hits its limit","same",["The card shows it stalled","Open the terminal to see why, then resume"],["The reason is on the task, with Try again"]]]],
["Agents, terminals and browser",[
 ["new","Start a new agent","same",["+ in a workspace, or in the Home window","Pick Claude or Codex"],["+ beside Sessions, pick Claude or Codex","It opens in the project you are in"]],
 ["run","See the run behind a session","same",["The panel button at the top right: plan, review, backlog, notes"],["The same button at the top right of Terminal and Browser","What you asked at the top, then steps, result and Approve, then Plan and Review below","Changes, what is left to do and notes are rows below that"]],
 ["direct","Work you gave straight to Claude","new",["Not on the Tasks page, only its terminal"],["Listed in Tasks too, marked Terminal or Outside kaizen","Open in a kaizen terminal: press it to go there","Outside kaizen: you can follow it, and Continue here once it has finished"]],
 ["agent","Talk to an agent directly","same",["Type in its terminal tab"],["Type in its terminal, under Terminal"]],
 ["editor","Edit a file yourself","same",["+ in the workspace, Editor"],["+ beside Sessions, Editor","Or open Changes in a task, pick a file and press Edit"]],
 ["shell","Open a terminal","same",["+, then Shell"],["+, then Terminal"]],
 ["browser","Open a browser","same",["+, then Browser, type the localhost address"],["+, then Browser","Run an app from there, or type the address"]],
 ["terminal","Close one","same",["× on a shell ends it, × on an agent only hides it"],["The same: an agent stays in Sessions and keeps running"]],
 ["menu","See everything that is open","short",["Terminal page, or the count in the footer"],["Always listed under Sessions in the menu","On the phone the menu button is at the top left of every page"]]]],
["Find your way",[
 ["project","Add a project","same",["New project, or click a folder under Projects"],["+ beside Projects, type a name or folder"]],
 ["many","Find your way with many projects","new",["Every project and workspace in one long list, with a filter"],["What needs you is on top, five of each, then Show more","Press the magnifier beside Projects to find one. Press a project and only its sessions stay"]],
 ["menu","Look at one project","same",["Click its row, its workspace opens"],["Click it: its chat and its tasks only","Everything shows all of them again"]],
 ["search","Find something","same",["Search in the side menu, or Ctrl K: workspaces and tasks"],["Search, or Ctrl K: a page with one list, what needs you first","It finds sessions and chat messages too, each under its own heading"]],
 ["older","Read an older chat","same",["Home lists your chats"],["Older chats, behind the …","New: one chat for everything replaces starting a new one each time"]],
 ["computers","Use another computer, check usage","same",["Computer name and usage in the footer"],["Both at the bottom of the menu: usage on the left, the computer on the right. Press its name to switch"]],
 ["settings","Change a setting","short",["Settings at the bottom of the menu, 19 pages"],["The … at the top of the menu, Settings: one page","All settings opens today's pages"]],
 ["full","Power tools","full",["Everything else: Icebox sources and sorting, advanced settings, archive"],["The three dots, Full view: today's kaizen, unchanged","Simple | Full in its sidebar brings you back","Same projects and running agents, nothing restarts","It opens next time in the view you left, on each device"]]]],
["When something is off",[
 ["empty","First time, nothing here yet","same",["Welcome steps, then an empty chat"],["The same welcome, then three things to try"]],
 ["clear","Nothing needs you","same",["The Tasks count is gone"],["The badges go away. Idea 2 says Nothing needs you"]],
 ["loading","Slow to load","same",["Placeholders while it loads"],["The same, in the shape of the chat"]],
 ["error","kaizen is not running","same",["A notice that it cannot be reached"],["It says so, with Try again"]]]]
];
const TAG={same:"Same as today",short:"Fewer steps",new:"New",full:"Stays in Full"};
