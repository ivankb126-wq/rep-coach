export function PlaceholderPage({ title, text }: { title: string; text: string }) {
  return (
    <div class="screen">
      <h1 class="title" style="margin-top:28px">
        {title}
      </h1>
      <div class="card sub">{text}</div>
    </div>
  );
}
