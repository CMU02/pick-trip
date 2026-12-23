// 구조화 데이터. 외부에서 온 글이 섞여도 React가 문자열 children 안의 </script>를
// 바꿔 주므로 스크립트가 일찍 끝나지 않는다. dangerouslySetInnerHTML은 그 처리를
// 건너뛰므로 쓰지 않는다.
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json">{JSON.stringify(data)}</script>;
}
