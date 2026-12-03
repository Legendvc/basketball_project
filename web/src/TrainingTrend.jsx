export default function TrainingTrend({ days }) {
  const chronologicalDays = [...days].reverse();

  return (
    <table className="training-trend">
      <caption>每日命中率趋势</caption>
      <thead>
        <tr>
          <th scope="col">日期</th>
          <th scope="col">投篮</th>
          <th scope="col">命中</th>
          <th scope="col">命中率</th>
        </tr>
      </thead>
      <tbody>
        {chronologicalDays.map((day) => (
          <tr key={day.date}>
            <th scope="row"><time dateTime={day.date}>{day.date}</time></th>
            <td>{day.shots}</td>
            <td>{day.made}</td>
            <td>
              <div className="trend-value">
                <span className="trend-track" aria-hidden="true">
                  <span className="trend-fill" style={{ inlineSize: `${day.percentage}%` }} />
                </span>
                <span>{day.percentage.toFixed(1)}%</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
