// The conversation behind "Try a sample": it shows a reply, reactions and formatting.
// from: 'me' or 'them'. ago: minutes before now. re: index of the message it answers.
export const SAMPLE = {
  person: { name: 'Maya Park', color: 'c3', about: 'Sample: a friend who plans everything' },
  messages: [
    { from: 'them', ago: 1530, text: 'Hey! Are you still up for Saturday?' },
    { from: 'me', ago: 1524, text: 'Yes! I was hoping we could try that new noodle place' },
    { from: 'them', ago: 1521, text: 'Ooh yes. Lunch or dinner?' },
    { from: 'me', ago: 1515, text: 'Dinner. I have to be honest though, I can’t stay *too* late this time', react: '👍' },
    { from: 'them', ago: 42, text: 'Totally fine. Shall I book a table for 7?', re: 3 },
    { from: 'me', ago: 38, text: 'Perfect, thank you for sorting it 🙏', react: '❤️' },
    { from: 'them', ago: 12, text: 'Booked:\n- Saturday, *7 pm*\n- By the window' },
    { from: 'them', ago: 11, text: 'How has your week been?' },
  ],
};
