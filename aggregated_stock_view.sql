CREATE OR REPLACE VIEW aggregated_stock_view WITH (security_invoker = on) AS
SELECT 
  name, 
  composition, 
  SUM(stock_packets) AS total_packets
FROM 
  medicines
GROUP BY 
  name, composition;
